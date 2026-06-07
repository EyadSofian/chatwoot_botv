import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const load = (f) => JSON.parse(readFileSync(join(__dirname, 'config', f), 'utf8'));

export const flow = load('flow.json');
export const teams = load('teams.json');

export const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  webhookSecret: process.env.BOT_WEBHOOK_SECRET || '',
  inboxId: process.env.CHATWOOT_INBOX_ID || '',
  sessionTtl: parseInt(process.env.SESSION_TTL_SECONDS || '86400', 10),
  typingDelayMs: parseInt(process.env.TYPING_DELAY_MS || '1200', 10),
  maxRetries: parseInt(process.env.MAX_RETRIES || '2', 10),
  labelChatbot: process.env.LABEL_CHATBOT || 'Chatbot',
  labelOutsideBH: process.env.LABEL_OUTSIDE_BH || 'Outside BH',
  bh: {
    timezone: process.env.BH_TIMEZONE || 'Africa/Cairo',
    startHour: parseInt(process.env.BH_START_HOUR || '11', 10),
    endHour: parseInt(process.env.BH_END_HOUR || '21', 10),
    workdays: (process.env.BH_WORKDAYS || '6,0,1,2,3,4').split(',').map((n) => parseInt(n, 10)),
  },
};
