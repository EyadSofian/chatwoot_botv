import Redis from 'ioredis';
import { env } from './config.js';

export const redis = new Redis(process.env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
});

redis.on('error', (e) => console.error('[redis]', e.message));

const sKey = (id) => `cwbot:session:${id}`;
const mKey = (id) => `cwbot:msg:${id}`;

export async function getSession(convId) {
  const raw = await redis.get(sKey(convId));
  return raw ? JSON.parse(raw) : null;
}

export async function setSession(convId, data) {
  await redis.set(sKey(convId), JSON.stringify(data), 'EX', env.sessionTtl);
}

export async function clearSession(convId) {
  await redis.del(sKey(convId));
}

// Returns true if this message id was already processed (dedup of webhook retries).
export async function alreadySeen(msgId) {
  const r = await redis.set(mKey(msgId), '1', 'EX', 3600, 'NX');
  return r === null;
}
