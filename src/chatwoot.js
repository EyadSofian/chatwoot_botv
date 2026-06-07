import axios from 'axios';

const base = () =>
  `${process.env.CHATWOOT_BASE_URL}/api/v1/accounts/${process.env.CHATWOOT_ACCOUNT_ID}`;

const http = axios.create({
  timeout: 15000,
  headers: {
    api_access_token: process.env.CHATWOOT_API_TOKEN,
    'Content-Type': 'application/json',
  },
});

async function withRetry(fn, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      // don't retry client errors except rate-limit
      if (status && status < 500 && status !== 429) break;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

export async function sendText(convId, content) {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/messages`, {
      content,
      message_type: 'outgoing',
    }),
  );
}

export async function sendSelect(convId, content, items) {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/messages`, {
      content,
      message_type: 'outgoing',
      content_type: 'input_select',
      content_attributes: {
        items: items.map((i) => ({ title: i.title, value: i.value })),
      },
    }),
  );
}

export async function sendPrivateNote(convId, content) {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/messages`, {
      content,
      message_type: 'outgoing',
      private: true,
    }),
  );
}

export async function assignTeam(convId, teamId) {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/assignments`, { team_id: teamId }),
  );
}

export async function toggleStatus(convId, status = 'open') {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/toggle_status`, { status }),
  );
}

export async function getConversation(convId) {
  const { data } = await withRetry(() => http.get(`${base()}/conversations/${convId}`));
  return data;
}

// Chatwoot labels API is a SET operation: it replaces all labels with the array given.
export async function setLabels(convId, labels) {
  return withRetry(() =>
    http.post(`${base()}/conversations/${convId}/labels`, { labels }),
  );
}

// Merge helper: fetch current labels, remove + add, write the full set back.
export async function mergeLabels(convId, add = [], remove = []) {
  let current = [];
  try {
    const conv = await getConversation(convId);
    current = Array.isArray(conv.labels) ? conv.labels : [];
  } catch {
    /* if fetch fails, proceed with just the additions */
  }
  const set = new Set(current);
  remove.forEach((l) => set.delete(l));
  add.forEach((l) => set.add(l));
  return setLabels(convId, [...set]);
}

export async function updateContact(contactId, payload) {
  return withRetry(() => http.put(`${base()}/contacts/${contactId}`, payload));
}

// Best-effort: not every Chatwoot version exposes this; caller wraps in try/catch.
export async function setConversationAttributes(convId, attrs) {
  return http.post(`${base()}/conversations/${convId}/custom_attributes`, {
    custom_attributes: attrs,
  });
}
