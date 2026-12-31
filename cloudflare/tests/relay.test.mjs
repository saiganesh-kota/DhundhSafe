/* Local end-to-end test: boots `wrangler dev` (miniflare/workerd,
   local Durable Objects), then checks the HTTP API contract and the
   two-client WebSocket relay against it. No Cloudflare account or
   network deploy involved.
   Run: npm test   (or: node tests/relay.test.mjs)
   Set BASE=http://localhost:8787 to test an already-running server
   instead of spawning one. */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = 8799;
const BASE = process.env.BASE || `http://127.0.0.1:${PORT}`;
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, data };
}

function wsClient(room, role) {
  const ws = new WebSocket(BASE.replace('http', 'ws') + `/ws?room=${room}&role=${role}`);
  const inbox = [];
  const waiters = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].pred(msg)) { waiters[i].resolve(msg); waiters.splice(i, 1); }
    }
  };
  const opened = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('ws connect failed ' + room + '/' + role));
    setTimeout(() => reject(new Error('ws connect timeout')), 8000);
  });
  function waitFor(pred, ms = 4000) {
    const found = inbox.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error('timed out waiting for ws message')), ms);
    });
  }
  return { ws, inbox, opened, waitFor, send: m => ws.send(JSON.stringify(m)) };
}

let child = null;
async function startServer() {
  if (process.env.BASE) return;
  child = spawn('npx', ['--yes', 'wrangler', 'dev', '--port', String(PORT),
    '--ip', '127.0.0.1', '--local'],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 90; i++) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return;
    } catch { /* not up yet */ }
    if (child.exitCode !== null) throw new Error('wrangler dev exited early:\n' + log.slice(-2000));
    await sleep(1000);
  }
  throw new Error('wrangler dev did not come up:\n' + log.slice(-2000));
}

try {
  await startServer();
  console.log('Testing against ' + BASE);

  // ---- HTTP API contract (same shapes as the Node server) ----
  let r = await api('GET', '/api/health');
  check('health ok, mode cloudflare', r.status === 200 && r.data.ok === true && r.data.mode === 'cloudflare');
  r = await api('GET', '/api/objectives');
  check('7 objectives', r.status === 200 && r.data.objectives.length === 7);
  r = await api('GET', '/api/dashboard');
  check('dashboard sensors+worst', r.status === 200 && r.data.sensors.length === 4 && !!r.data.worst);
  r = await api('POST', '/api/route', { from: 'Guntur', to: 'Vijayawada', hour: 5 });
  check('route plan', r.status === 200 && !!r.data.plan.decision);
  r = await api('POST', '/api/reports', { km: 42, visibility: 15, hazard: 'dense-fog', note: 'test' });
  check('report created + dashboard', r.status === 201 && r.data.report.risk.level === 'critical' && !!r.data.dashboard);
  r = await api('POST', '/api/reports', { km: 9999, visibility: 15, hazard: 'dense-fog' });
  check('bad report 400', r.status === 400);
  r = await api('POST', '/api/alerts', { contact: 'test@example.com', route: 'NH-48' });
  check('alert saved, honest no-email message',
    r.status === 201 && /not configured/.test(r.data.message), JSON.stringify(r.data));
  r = await api('GET', '/api/unknown');
  check('unknown api 404 json', r.status === 404 && r.data.error === 'not found');

  const code = 'T' + Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  r = await api('POST', '/api/rooms', { code });
  check('room create 201', r.status === 201 && r.data.room.code === code);
  r = await api('POST', '/api/rooms', { code });
  check('repeat create same code 200 existing', r.status === 200 && r.data.room.code === code);
  r = await api('POST', '/api/rooms', {});
  check('generated code room 201', r.status === 201 && /^[A-Z0-9]{5}$/.test(r.data.room.code));
  r = await api('GET', '/api/rooms/ZZZZ9');
  check('missing room 404', r.status === 404);
  r = await api('POST', `/api/rooms/${code}/join`, { role: 'searcher', name: 'Driver' });
  check('driver join', r.status === 200 && r.data.room.seats.searcher === 'Driver');
  r = await api('POST', `/api/rooms/${code}/join`, { role: 'warden', name: 'Warden' });
  check('warden join -> ready', r.status === 200 && r.data.room.status === 'ready');
  r = await api('POST', `/api/rooms/${code}/join`, { role: 'warden', name: 'Other' });
  check('seat taken 409', r.status === 409);
  r = await api('POST', `/api/rooms/${code}/start`, {});
  check('start playing', r.status === 200 && r.data.room.status === 'playing');
  r = await api('POST', `/api/rooms/${code}/warden`, { action: 'verify' });
  check('warden out of order 409', r.status === 409);
  r = await api('POST', `/api/rooms/${code}/warden`, { action: 'bogus' });
  check('bad warden action 400', r.status === 400);
  r = await api('POST', `/api/rooms/${code}/warden`, { action: 'speed', value: 33 });
  check('bad speed 400', r.status === 400);
  for (const action of ['observe', 'verify', 'route']) {
    r = await api('POST', `/api/rooms/${code}/warden`, { action });
    check('warden ' + action, r.status === 200);
  }
  r = await api('POST', `/api/rooms/${code}/complete`, { step: 0 });
  check('complete step 0', r.status === 200 && r.data.room.step === 1);
  r = await api('GET', `/api/rooms/${code}`);
  check('room persisted in DO (step 1, stage 3)',
    r.status === 200 && r.data.room.step === 1 && r.data.room.wardenStage === 3 && !!r.data.debrief);

  const home = await fetch(BASE + '/');
  const homeText = await home.text();
  check('static index served', home.status === 200 && /DhundhSafe/i.test(homeText));
  const cfg = await fetch(BASE + '/config.js');
  check('static config.js served', cfg.status === 200);

  // ---- WebSocket relay: driver + warden + stranger room ----
  const driver = wsClient(code, 'driver');
  const warden = wsClient(code, 'warden');
  const stranger = wsClient('OTHR1', 'warden');
  await Promise.all([driver.opened, warden.opened, stranger.opened]);
  check('ws connect driver+warden+stranger', true);

  driver.send({ type: 'state', x: 1, z: 2 });
  const got = await warden.waitFor(m => m.type === 'state');
  check('driver state -> warden, server-stamped room/from',
    got.x === 1 && got.room === code && typeof got.from === 'string');

  warden.send({ type: 'join', name: 'Warden' });
  warden.send({ type: 'warden', action: 'route' });
  await driver.waitFor(m => m.type === 'join');
  await driver.waitFor(m => m.type === 'warden');
  check('warden join+warden -> driver', true);

  // role spoof: driver tries warden-only type, warden tries driver-only
  driver.send({ type: 'warden', action: 'route', spoof: true });
  warden.send({ type: 'state', spoof: true });
  // unknown type + oversized payload
  driver.send({ type: 'bogus' });
  driver.send({ type: 'state', blob: 'x'.repeat(5000) });
  await sleep(600);
  check('role-spoofed messages dropped',
    !warden.inbox.some(m => m.spoof) && !driver.inbox.some(m => m.spoof));
  check('unknown type + oversized dropped',
    !warden.inbox.some(m => m.type === 'bogus') && !warden.inbox.some(m => m.blob));
  check('sender gets no echo', !driver.inbox.some(m => m.type === 'state'));
  check('other room receives nothing', stranger.inbox.length === 0);

  driver.send({ type: 'left' });
  await warden.waitFor(m => m.type === 'left');
  check('left relayed', true);

  // bad room code must not connect
  let badRejected = false;
  try { await wsClient('bad!', 'driver').opened; } catch { badRejected = true; }
  check('bad room code rejected', badRejected);

  // spoofed role/from/room in body are overwritten by the server stamp
  driver.send({ type: 'state', role: 'warden', from: 'fake', room: 'OTHR1', stamp: true });
  const stamped = await warden.waitFor(m => m.stamp);
  check('spoofed role/from/room overwritten',
    stamped.role === 'driver' && stamped.from !== 'fake' && stamped.room === code);

  driver.ws.close(); warden.ws.close(); stranger.ws.close();

  // ---- server-side validation + write rate limit (last: burst) ----
  r = await api('POST', '/api/alerts', { contact: 'not-an-email', route: 'NH-48' });
  check('bad alert 400', r.status === 400);
  r = await api('POST', '/api/route', { from: '', to: '', hour: 99 });
  check('bad route plan 400', r.status === 400);
  r = await api('POST', `/api/rooms/${code}/complete`, { step: 99 });
  check('bad objective 400', r.status === 400);
  let saw400 = false, saw429 = false;
  for (let i = 0; i < 40; i++) {
    r = await api('POST', '/api/reports', { km: 9999, visibility: 15, hazard: 'dense-fog' });
    if (r.status === 400) saw400 = true;
    if (r.status === 429) { saw429 = true; break; }
  }
  check('write burst rate-limited (400 then 429)', saw400 && saw429);
} catch (e) {
  failed++;
  console.log('FAIL  exception — ' + e.message);
} finally {
  if (child) { child.kill('SIGTERM'); await sleep(500); child.kill('SIGKILL'); }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
