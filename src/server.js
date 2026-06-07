import express from 'express';
import pino from 'pino';
import { env } from './config.js';
import { alreadySeen } from './state.js';
import { advance } from './engine.js';

const log = pino({ level: process.env.LOG_LEVEL || 'info' });
const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => res.status(200).send('ok'));

// normalize Chatwoot message_type (string "incoming"/"outgoing" or int 0/1)
const isIncoming = (mt) => mt === 'incoming' || mt === 0;

app.post('/webhook', async (req, res) => {
  if (env.webhookSecret) {
    const sig = req.query.secret || req.get('x-bot-secret');
    if (sig !== env.webhookSecret) return res.sendStatus(401);
  }
  // ACK immediately, process async (Chatwoot retries on slow/failed responses)
  res.sendStatus(200);

  try {
    const e = req.body || {};
    if (e.event !== 'message_created') return;
    if (!isIncoming(e.message_type)) return;            // ignore outgoing/bot echoes
    if (e.sender?.type === 'agent_bot') return;
    if (e.private) return;

    const conv = e.conversation || {};
    const convId = conv.id;
    if (!convId) return;

    // don't talk over a human agent that already picked up
    if (conv.meta?.assignee?.id) return;

    // optional single-inbox filter
    if (env.inboxId && String(e.inbox?.id ?? conv.inbox_id) !== String(env.inboxId)) return;

    if (e.id && (await alreadySeen(e.id))) return;       // dedup webhook retries

    const contactId = e.sender?.id || conv.meta?.sender?.id;
    const text = e.content;

    await advance(convId, contactId, text);
  } catch (err) {
    log.error({ err: err.message }, 'webhook processing error');
  }
});

app.listen(env.port, () => log.info(`chatwoot-ops-bot listening on :${env.port}`));
