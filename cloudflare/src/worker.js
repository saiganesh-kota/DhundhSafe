/* DhundhSafe on Cloudflare Workers + Durable Objects (free plan).
   One origin serves everything, same contract as the Node self-host
   build (src/server.js + src/ws.js):
   - static frontend from Workers Static Assets (public/)
   - /api/* JSON routes, response shapes unchanged for public/app.js
     and public/game.js
   - /ws?room=CODE&role=driver|warden two-device WebSocket relay
   State: one Room Durable Object per room code (room state + its
   WebSockets, Hibernation API), one global State Durable Object for
   fog reports + alert signups. SQLite-backed DOs = free plan.
   No email alerts are sent (signup stored only, UI message says so);
   fog sensors are simulated sample data, exactly as before. */
import { DurableObject } from 'cloudflare:workers';
import * as core from './core.js';

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com https://unpkg.com 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://nominatim.openstreetmap.org https://router.project-osrm.org https://api.open-meteo.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

function json(code, obj) {
  return new Response(JSON.stringify(obj), {
    status: code,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SEC_HEADERS },
  });
}

/* Per-IP rate limits. Writes that create data (fog report, alert
   signup, room create, route plan) are counted in the single
   global State Durable Object (30/min), because a per-isolate
   counter is spread too thin across Workers isolates to hold.
   The rest are best-effort per-isolate damping: general API
   600/min (lobby poll is ~30/min), in-room actions
   (join/start/warden/complete) 120/min — plenty for two players
   on one IP — and WebSocket upgrades 60/min. */
const hits = new Map();
function rateLimited(request, bucket, limit) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const key = bucket + ':' + ip;
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now - h.start >= 60000) { h = { start: now, count: 0 }; hits.set(key, h); }
  if (hits.size > 10000) hits.clear();
  return ++h.count > limit;
}
function tooMany() {
  const res = json(429, { error: 'too many requests - slow down' });
  res.headers.set('Retry-After', '60');
  return res;
}
/* Write limit counted in the State DO (see State.#rateLimit).
   Fail open if the check itself errors: a limiter outage must not
   take the app down with it. */
async function writeLimited(request, env) {
  try {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const res = await env.STATE.get(env.STATE.idFromName('global')).fetch(
      'https://state/internal/ratelimit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, limit: 30 }),
      });
    return res.status === 429;
  } catch { return false; }
}

/* Same body rules as the Node server: <=16 KB, must be a JSON object. */
async function readBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16384) throw new Error('body too large');
  let parsed;
  try { parsed = JSON.parse(text || '{}'); } catch { throw new Error('invalid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('body must be a JSON object');
  }
  return parsed;
}

const WS_TYPES = ['state', 'warden', 'join', 'pause', 'restart', 'start', 'left', 'route'];
const WS_MAX_PAYLOAD = 4096;   // Lambda / Node parity
const WS_MAX_PER_ROOM = 8;     // driver + warden + reconnect overlap

/* One Durable Object per room code: owns the room record and every
   WebSocket in that room, so relay + role checks need no cross-object
   coordination. Room state persists in DO storage (survives the
   object hibernating/evicting, unlike the in-memory Node store). */
export class Room extends DurableObject {
  #wsHits = new Map();
  async #room() { return (await this.ctx.storage.get('room')) || null; }
  async #save(room) { await this.ctx.storage.put('room', room); }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') return this.#upgrade(request, url);

    if (url.pathname === '/internal/create' && request.method === 'POST') {
      const { code } = await readBody(request);
      const existing = await this.#room();
      if (existing) return json(200, { existed: true, room: existing });
      const room = core.createRoom(code);
      await this.#save(room);
      return json(201, { existed: false, room });
    }

    const m = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})(?:\/(join|start|warden|complete))?$/);
    if (!m) return json(404, { error: 'not found' });
    const room = await this.#room();
    if (!room) return json(404, { error: 'room not found' });
    if (request.method === 'GET' && !m[2]) {
      return json(200, { room, debrief: core.debrief(room) });
    }
    if (request.method !== 'POST' || !m[2]) return json(404, { error: 'not found' });

    let b;
    try { b = await readBody(request); } catch (e) { return json(400, { error: e.message }); }

    /* Validation order/status parity with the Node server (which
       mirrors the Lambda): malformed = 400 before state checks,
       state conflicts = 409. */
    if (m[2] === 'warden' && !['observe', 'verify', 'route', 'speed', 'warning', 'convoy'].includes(b.action)) {
      return json(400, { error: 'bad warden action' });
    }
    if (m[2] === 'warden' && b.action === 'speed' &&
        ![15, 25, 40, 60].includes(typeof b.value === 'number' ? b.value : NaN)) {
      return json(400, { error: 'speed limit must be 15, 25, 40 or 60' });
    }
    if (m[2] === 'complete' &&
        (!Number.isInteger(b.step) || b.step < 0 || b.step >= core.OBJECTIVES.length)) {
      return json(400, { error: 'bad objective' });
    }
    if (m[2] === 'complete' && b.step === 3 && room.wardenStage < 3) {
      return json(400, { error: 'warden must observe, verify, send route first' });
    }

    let out;
    if (m[2] === 'join') {
      out = core.joinRoom(room, b.role, typeof b.name === 'string' ? b.name.slice(0, 40) : '');
    } else if (m[2] === 'start') out = core.startRoom(room);
    else if (m[2] === 'warden') {
      out = ['speed', 'warning', 'convoy'].includes(b.action)
        ? core.wardenControl(room, b.action, b.value)
        : core.wardenAction(room, b.action);
    } else out = core.completeObjective(room, b.step);

    if (!out.ok) {
      return json(
        ['seat taken', 'not playing', 'out of order', 'wrong objective'].includes(out.error) ? 409 : 400,
        { error: out.error });
    }
    await this.#save(room);
    const resp = { room, debrief: core.debrief(room) };
    if (out.stage !== undefined) resp.stage = out.stage;
    if (out.speedLimit !== undefined) resp.speedLimit = out.speedLimit;
    if (out.convoy !== undefined) resp.convoy = out.convoy;
    return json(200, resp);
  }

  #upgrade(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return json(400, { error: 'websocket upgrade required' });
    }
    const room = String(url.searchParams.get('room') || '');
    const role = String(url.searchParams.get('role') || '');
    if (!/^[A-Z0-9]{5}$/.test(room) || (role !== 'driver' && role !== 'warden')) {
      return json(400, { error: 'bad room or role' });
    }
    if (this.ctx.getWebSockets().length >= WS_MAX_PER_ROOM) {
      return json(503, { error: 'room connection limit' });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    /* Hibernation API: the object can sleep between messages without
       dropping sockets (free-plan friendly). Role/room/id ride in the
       socket attachment, which survives hibernation. */
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ room, role, id: 'c' + crypto.randomUUID().slice(0, 8) });
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    if (typeof message !== 'string') return; // game speaks JSON text
    if (new TextEncoder().encode(message).length > WS_MAX_PAYLOAD) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    if (!WS_TYPES.includes(msg.type)) return;
    const me = ws.deserializeAttachment() || {};
    if (((msg.type === 'state' || msg.type === 'route') && me.role !== 'driver') ||
        ((msg.type === 'warden' || msg.type === 'join') && me.role !== 'warden')) {
      return; // role spoof attempt: drop (Node/Lambda parity)
    }
    /* Per-socket message cap: driver state sync is ~5/s (300/min);
       600/min leaves headroom and drops flood excess. In-memory on
       the DO instance, so it resets if the object hibernates. */
    const now = Date.now();
    let w = this.#wsHits.get(me.id);
    if (!w || now - w.start >= 60000) { w = { start: now, count: 0 }; this.#wsHits.set(me.id, w); }
    if (++w.count > 600) return;
    /* Broadcast to the OTHER sockets in this room (the DO *is* the
       room, so no body-named room can leak across), server-stamped:
       room/from/role in the body are overwritten, never trusted. */
    const text = JSON.stringify({ ...msg, room: me.room, from: me.id, role: me.role });
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws) {
        try { other.send(text); } catch { /* socket going away */ }
      }
    }
  }

  /* No server-sent 'left' on disconnect: Node/AWS parity. The client
     sends {type:'left'} explicitly; a reconnect blip must not tell
     the partner the drill is over. */
  webSocketClose() {}
  webSocketError() {}
}

/* Single global object for fog reports + alert signups (was in-memory
   arrays in the Node server; now persisted in DO storage, capped the
   same way). Seeded with the same two sample reports on first use. */
export class State extends DurableObject {
  #writeHits = new Map();
  /* One global instance, so this in-memory counter is the real
     per-IP write limit (resets only if the object is evicted). */
  #rateLimit(ip, limit) {
    const now = Date.now();
    let h = this.#writeHits.get(ip);
    if (!h || now - h.start >= 60000) { h = { start: now, count: 0 }; this.#writeHits.set(ip, h); }
    if (this.#writeHits.size > 10000) this.#writeHits.clear();
    return ++h.count > limit;
  }

  async #reports() {
    let reports = await this.ctx.storage.get('reports');
    if (!reports) {
      reports = [
        { km: 42, visibility: 20, hazard: 'dense-fog', note: 'River bridge, near zero visibility', risk: core.riskFor(20), at: Date.now() - 600000 },
        { km: 67, visibility: 55, hazard: 'stopped-vehicle', note: 'Truck on shoulder, hazards on', risk: core.riskFor(55), at: Date.now() - 300000 },
      ];
      await this.ctx.storage.put('reports', reports);
    }
    return reports;
  }

  async fetch(request) {
    const url = new URL(request.url);
    /* Internal only: the Worker forwards just /api/dashboard,
       /api/reports and /api/alerts here, so this path is not
       reachable from the public internet. */
    if (request.method === 'POST' && url.pathname === '/internal/ratelimit') {
      const { ip, limit } = await readBody(request);
      return this.#rateLimit(String(ip || 'unknown'), Number(limit) || 30)
        ? tooMany() : json(200, { ok: true });
    }
    if (request.method === 'GET' && url.pathname === '/api/dashboard') {
      return json(200, core.dashboard(await this.#reports()));
    }
    if (request.method === 'GET' && url.pathname === '/api/reports') {
      const reports = await this.#reports();
      return json(200, { reports: reports.slice(-20).reverse() });
    }
    if (request.method === 'POST' && url.pathname === '/api/reports') {
      let b;
      try { b = await readBody(request); } catch (e) { return json(400, { error: e.message }); }
      try {
        const r = core.validateReport(b);
        const reports = await this.#reports();
        reports.push(r);
        if (reports.length > 200) reports.splice(0, reports.length - 200);
        await this.ctx.storage.put('reports', reports);
        return json(201, { report: r, dashboard: core.dashboard(reports) });
      } catch (e) { return json(400, { error: e.message }); }
    }
    if (request.method === 'POST' && url.pathname === '/api/alerts') {
      let b;
      try { b = await readBody(request); } catch (e) { return json(400, { error: e.message }); }
      try {
        const a = core.validateAlert(b);
        const alerts = (await this.ctx.storage.get('alerts')) || [];
        alerts.push(a);
        if (alerts.length > 200) alerts.splice(0, alerts.length - 200);
        await this.ctx.storage.put('alerts', alerts);
        return json(201, {
          alert: a,
          message: 'Alert signup saved for ' + a.route +
            ' (email delivery is not configured on this free Cloudflare server)',
        });
      } catch (e) { return json(400, { error: e.message }); }
    }
    return json(404, { error: 'not found' });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const room = String(url.searchParams.get('room') || '');
      const role = String(url.searchParams.get('role') || '');
      if (!/^[A-Z0-9]{5}$/.test(room) || (role !== 'driver' && role !== 'warden')) {
        return json(400, { error: 'bad room or role' });
      }
      /* Same-origin check (defence in depth, not auth — Node parity):
         browsers always send Origin on upgrade. */
      const origin = request.headers.get('Origin') || '';
      if (origin) {
        let originHost = '';
        try { originHost = new URL(origin).host; } catch { /* malformed */ }
        if (originHost !== url.host) return json(403, { error: 'forbidden origin' });
      }
      if (rateLimited(request, 'ws', 60)) return tooMany();
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
    }

    if (!url.pathname.startsWith('/api/')) {
      /* Static assets normally serve before the Worker runs
         (run_worker_first only lists /api/* and /ws); this is the
         fallback if config changes. */
      return env.ASSETS.fetch(request);
    }

    if (rateLimited(request, 'api', 600)) return tooMany();
    /* Tighter bucket for writes that create data, checked before
       validation so a flood of bad input is damped too. */
    if (request.method === 'POST' &&
        ['/api/reports', '/api/alerts', '/api/rooms', '/api/route'].includes(url.pathname) &&
        await writeLimited(request, env)) return tooMany();
    if (request.method === 'POST' &&
        /^\/api\/rooms\/[A-Z0-9]{5}\/(join|start|warden|complete)$/.test(url.pathname) &&
        rateLimited(request, 'room', 120)) return tooMany();

    if (request.method === 'GET' && url.pathname === '/api/health') {
      return json(200, { ok: true, service: 'dhundhsafe', mode: 'cloudflare' });
    }
    if (request.method === 'GET' && url.pathname === '/api/objectives') {
      return json(200, { objectives: core.OBJECTIVES });
    }
    if (request.method === 'POST' && url.pathname === '/api/route') {
      let b;
      try { b = await readBody(request); } catch (e) { return json(400, { error: e.message }); }
      try { return json(200, { plan: core.routePlan(b) }); }
      catch (e) { return json(400, { error: e.message }); }
    }
    if (url.pathname === '/api/dashboard' || url.pathname === '/api/reports' ||
        url.pathname === '/api/alerts') {
      return env.STATE.get(env.STATE.idFromName('global')).fetch(request);
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      let b = {};
      try { b = await readBody(request); } catch (e) { return json(400, { error: e.message }); }
      const requested = /^[A-Z0-9]{5}$/.test(String(b.code || '')) ? String(b.code) : null;
      /* Only a requested code returns its existing room (repeat
         create); a generated code that collides must regenerate,
         not hand back someone else's room (Node/Lambda parity). */
      for (let attempt = 0; attempt < 10; attempt++) {
        const code = requested || core.makeCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch('https://room/internal/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = await res.json();
        if (!data.existed) return json(201, { room: data.room });
        if (requested) return json(200, { room: data.room });
      }
      return json(503, { error: 'could not allocate a room code, try again' });
    }

    const m = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})(?:\/(join|start|warden|complete))?$/);
    if (m) {
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(request);
    }

    return json(404, { error: 'not found' });
  },
};
