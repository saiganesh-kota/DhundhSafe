# DhundhSafe — Cloudflare deploy (free, no GitHub push, no card)

Live link in ~3 minutes from this folder on your laptop. Nothing is
pushed to GitHub; your repos stay exactly as they are. Cloudflare
Workers Free + Durable Objects + a free `workers.dev` subdomain —
no credit card at signup or deploy.

What runs where:

- **Frontend** (`public/`) — Workers Static Assets (free, unlimited requests)
- **`/api/*`** — the Worker (`src/worker.js`), same response shapes as before
- **Rooms + two-device WebSocket (`/ws`)** — one Durable Object per room code
- **Fog reports + alert signups** — one global Durable Object
- Solo mode, real From→To route (OSRM/Nominatim) and weather
  (Open-Meteo) browser calls work unchanged. Fog sensors are still
  simulated sample data, labelled as before.

## Deploy (Windows, double-click)

1. Make sure Node.js LTS is installed (https://nodejs.org) — you
   already have it if `node --version` works in PowerShell.
2. Double-click **`DEPLOY.bat`** in this folder.
3. First time only: a browser opens for Cloudflare login. Create a
   free account (email + password, **no card**) or log in, click
   **Allow/Authorize**, come back to the black window.
4. Deploy runs and prints your live link, like
   `https://dhundhsafe.YOUR-NAME.workers.dev`
5. Open it on phone + laptop: create a room, share the `?room=CODE`
   link — the second device joins as Warden, no login/typing.

Redeploy after any code change = double-click `DEPLOY.bat` again
(login is remembered). Same link every time.

## Deploy (manual / Mac / Linux)

```bash
cd dhundhsafe-cloudflare
npx wrangler login    # once, browser opens
npx wrangler deploy   # prints the workers.dev live link
```

## Test locally (no account needed)

```bash
npm test              # boots wrangler dev locally, API + 2-client WS relay checks
npx wrangler dev      # play it at http://localhost:8787
```

## Honest limits (free plan)

- **Quotas:** Workers Free = 100,000 Worker requests/day and
  SQLite Durable Objects 100,000 requests/day; static file requests
  don't count. A demo/interview link will not come close. If a quota
  is ever hit, requests fail until the next day — no surprise bill,
  there is no card on file.
- **No email alerts.** `/api/alerts` saves the signup only; the UI
  message says email delivery is not configured. (Same as the Node
  self-host build; SES/SNS are gone with AWS.)
- **State:** rooms/reports/alerts persist in Durable Object storage
  (better than the in-memory Node build — no sleep/restart wipe),
  but there is no backup/export and old rooms are never cleaned up.
  Fine for a demo link, not a production database.
- **No login/auth** — same as before: the 5-char room code is the
  only gate; roles are self-declared but role-spoofed WebSocket
  message types are dropped server-side.
- The `workers.dev` subdomain name is chosen at first Cloudflare
  signup; the Worker name `dhundhsafe` is in `wrangler.jsonc`.

## Files

| File | What |
|---|---|
| `DEPLOY.bat` | Double-click Windows deploy (login check + deploy + link) |
| `wrangler.jsonc` | Worker name, static assets, Durable Object bindings + SQLite migration |
| `src/worker.js` | API routes + `Room`/`State` Durable Objects + WS relay |
| `src/core.js` | Game/dashboard logic, ported unchanged from the Node build |
| `public/` | Frontend (unchanged except config comment; same-origin URLs) |
| `tests/relay.test.mjs` | Local API + two-client WebSocket test (`npm test`) |
