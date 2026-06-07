# Chatwoot Ops Bot (Engosoft) — WhatsApp routing

State-machine bot that mirrors the UChat operations flow: greet → main menu (5 departments) →
collect Name / Phone / Inquiry → business-hours check → assign to the right team + hand off to a human.

```
WhatsApp ──► Chatwoot (self-hosted) ──webhook──► Railway (Node.js)
                  ▲                                   │
                  └──────── Chatwoot API ◄────────────┘   + Redis (flow state, TTL)
```

- **State:** Redis (one key per conversation, auto-expires after `SESSION_TTL_SECONDS`).
- **Menu:** Chatwoot `input_select` → renders as WhatsApp **buttons (≤3)** / **list (4–10)** automatically.
- **Matching:** Hybrid — button payload → number → exact title → Arabic keyword → contains.
- **DRY:** one shared intake (name/phone/inquiry); department is carried as `context`, so the BH check
  and handoff exist **once**, not 5×.

## Files you edit
- `src/config/flow.json` — all Arabic copy, menu items, keywords, routing. **Verify the texts against your UChat flow.**
- `src/config/teams.json` — set the real `team_id` for each department (see step 5).
- `.env` — secrets + business hours.

---

## 1. Railway
1. New project → Deploy from GitHub repo (push this folder) **or** `railway up` from CLI.
2. Add the **Redis** plugin → it injects `REDIS_URL` automatically.
3. Add the env vars from `.env.example` (skip `REDIS_URL`, the plugin provides it).
4. After deploy, copy the public domain, e.g. `https://ops-bot.up.railway.app`.
   Your webhook URL = `https://ops-bot.up.railway.app/webhook?secret=<BOT_WEBHOOK_SECRET>`

## 2. Create the Chatwoot Agent Bot
Self-hosted, via the **Platform API** (needs a Platform App access token from the super_admin console):
```bash
curl -X POST "https://chat.engosoft.com/platform/api/v1/agent_bots" \
  -H "api_access_token: <PLATFORM_APP_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Ops Bot", "outgoing_url": "https://ops-bot.up.railway.app/webhook?secret=<SECRET>" }'
```
The response includes `access_token` → put it in `CHATWOOT_API_TOKEN`.
(Newer Chatwoot also exposes Agent Bots under the dashboard — either path works.)

## 3. Connect the bot to the WhatsApp inbox
Dashboard → the WhatsApp inbox → **Settings → Bot → select "Ops Bot"**.
Now new conversations' messages POST to your webhook, and the bot replies with its own token.

## 4. Set `CHATWOOT_ACCOUNT_ID`
From any dashboard URL: `/app/accounts/<ACCOUNT_ID>/...`

## 5. Get team IDs → fill `teams.json`
```bash
curl "https://chat.engosoft.com/api/v1/accounts/<ACC>/teams" \
  -H "api_access_token: <ANY_ADMIN_OR_BOT_TOKEN>"
```
Map each department to its `id`.

## 6. Make sure the labels exist
Create these in Chatwoot → Labels: `Chatbot`, `Outside BH`, `New Customer`, `Ops Engineering`,
`Ops Architecture`, `Ops Development`, `Complain` (or rename in config to match what you have).

---

## Local run
```bash
cp .env.example .env   # fill values
npm install
npm run dev
```

## Notes / limits
- **WhatsApp `input_select`:** list-row title max ~24 chars, button title max ~20. Keep menu `title`
  short (full name lives in `context.department`). Long titles get truncated by WhatsApp.
- **Handoff = pause:** after handoff the session is flagged `handedOff` (kept under TTL); the bot stays
  silent so it never talks over the agent. The webhook also skips any conversation that already has a
  human `assignee`.
- **Lead data:** name/phone written to the **contact**; department/inquiry attempted as conversation
  custom attributes **and** always dropped as a **private note** (guaranteed visible to the agent,
  regardless of your Chatwoot version's attribute support).
- **Reset a conversation** for re-testing: delete its Redis key `cwbot:session:<conversation_id>`.

## Add a department
1. Add a menu item in `flow.json` (`value`, `keywords`, `context.team`, `context.department`).
2. Add the matching key in `teams.json` with its `team_id` + `labels_in`.
That's it — intake, BH logic, and handoff are reused automatically.
