import pino from 'pino';
import { flow, teams, env } from './config.js';
import { getSession, setSession, clearSession } from './state.js';
import { matchOption, isValidPhone, toE164 } from './matcher.js';
import { isWithinBusinessHours } from './businessHours.js';
import * as cw from './chatwoot.js';

const log = pino({ level: process.env.LOG_LEVEL || 'info' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const typing = () => sleep(env.typingDelayMs);

function render(text, session) {
  return (text || '').replace(/\{\{(\w+)\}\}/g, (_, k) =>
    session.data[k] ?? session.context[k] ?? '',
  );
}

function newSession() {
  return { step: flow.start, data: {}, context: {}, retries: 0, handedOff: false };
}

// Walk INTO the current step: emit its prompt, auto-chaining through plain message nodes.
async function enter(convId, contactId, session) {
  let node = flow.nodes[session.step];

  while (node && node.type === 'message') {
    if (node.addLabel) {
      try { await cw.mergeLabels(convId, [node.addLabel], []); } catch (e) { log.warn(e.message); }
    }
    await typing();
    await cw.sendText(convId, render(node.text, session));
    session.step = node.next;
    node = flow.nodes[session.step];
  }

  if (!node) {
    await clearSession(convId);
    return;
  }

  if (node.type === 'menu') {
    await typing();
    await cw.sendSelect(convId, render(node.text, session), node.items);
  } else if (node.type === 'question') {
    await typing();
    await cw.sendText(convId, render(node.text, session));
  } else if (node.type === 'handoff') {
    await doHandoff(convId, contactId, session);
  }
}

async function doHandoff(convId, contactId, session) {
  const teamCfg = teams[session.context.team] || {};
  const inBH = isWithinBusinessHours(new Date(), env.bh);

  // 1) push name/phone to the contact record
  try {
    const payload = {};
    if (session.data.name) payload.name = session.data.name;
    if (session.data.phone) payload.phone_number = toE164(session.data.phone);
    if (Object.keys(payload).length && contactId) await cw.updateContact(contactId, payload);
  } catch (e) { log.warn({ e: e.message }, 'contact update failed'); }

  // 2) conversation custom attributes (best-effort) + private note (guaranteed for the agent)
  const note =
    `📋 طلب جديد من البوت\n` +
    `القسم: ${session.context.department || '-'}\n` +
    `الاسم: ${session.data.name || '-'}\n` +
    `الموبايل: ${session.data.phone || '-'}\n` +
    `الاستفسار: ${session.data.inquiry || '-'}\n` +
    `الحالة: ${inBH ? 'داخل مواعيد العمل' : 'خارج مواعيد العمل'}`;
  try {
    await cw.setConversationAttributes(convId, {
      department: session.context.department,
      lead_name: session.data.name,
      lead_phone: session.data.phone,
      inquiry: session.data.inquiry,
    });
  } catch (e) { log.info('custom_attributes skipped: ' + e.message); }
  try { await cw.sendPrivateNote(convId, note); } catch (e) { log.warn(e.message); }

  // 3) labels: drop Chatbot, add department label (+ Outside BH when applicable)
  const add = [...(teamCfg.labels_in || [])];
  if (!inBH) add.push(env.labelOutsideBH);
  try { await cw.mergeLabels(convId, add, [env.labelChatbot]); } catch (e) { log.warn(e.message); }

  // 4) customer-facing closing message
  const closing = inBH ? flow.messages.in_bh : flow.messages.out_bh;
  await cw.sendText(convId, render(closing, session));

  // 5) assign to team + open
  if (teamCfg.team_id) {
    try { await cw.assignTeam(convId, teamCfg.team_id); } catch (e) { log.warn('assign failed: ' + e.message); }
  }
  try { await cw.toggleStatus(convId, 'open'); } catch (e) { log.warn(e.message); }

  // 6) pause the bot for this conversation
  session.handedOff = true;
  session.step = null;
  await setSession(convId, session);
  log.info({ convId, team: session.context.team, inBH }, 'handed off');
}

async function escalate(convId, contactId, session) {
  await cw.sendText(convId, flow.messages.unmatched);
  session.context = { ...session.context, team: 'sales', department: 'خدمة العملاء' };
  session.step = 'handoff';
  await enter(convId, contactId, session);
}

// Main entry: called per inbound customer message.
export async function advance(convId, contactId, incomingText) {
  let session = await getSession(convId);

  if (!session) {
    session = newSession();
    await enter(convId, contactId, session);
    if (!session.handedOff) await setSession(convId, session);
    return;
  }

  if (session.handedOff) return; // human is handling

  const node = flow.nodes[session.step];
  if (!node) { await clearSession(convId); return; }

  if (node.type === 'menu') {
    const hit = matchOption(incomingText, node.items);
    if (!hit) {
      session.retries = (session.retries || 0) + 1;
      if (session.retries >= env.maxRetries) { await escalate(convId, contactId, session); return; }
      await cw.sendSelect(convId, node.retryText || node.text, node.items);
      await setSession(convId, session);
      return;
    }
    session.retries = 0;
    if (hit.context) session.context = { ...session.context, ...hit.context };
    session.step = hit.next;
    await enter(convId, contactId, session);
    if (!session.handedOff) await setSession(convId, session);
    return;
  }

  if (node.type === 'question') {
    const value = (incomingText || '').trim();
    if (node.validate === 'phone' && !isValidPhone(value)) {
      session.retries = (session.retries || 0) + 1;
      if (session.retries < env.maxRetries) {
        await cw.sendText(convId, node.retryText || 'الرقم مش واضح، ابعت رقم موبايل صحيح من فضلك 🙏');
        await setSession(convId, session);
        return;
      }
    }
    session.retries = 0;
    session.data[node.field] = value;
    session.step = node.next;
    await enter(convId, contactId, session);
    if (!session.handedOff) await setSession(convId, session);
  }
}
