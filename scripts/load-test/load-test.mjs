#!/usr/bin/env node
// CPHIA live tracking load test. LOCAL TEST setup only: the app on 127.0.0.1 or localhost,
// connected to the local test Supabase from scripts/testdb. Never point this at a shared or
// live server: it signs volunteer sessions with the test secret and writes real readings.
//
//   node scripts/load-test/load-test.mjs --volunteers 650 --minutes 10
//
// Options: --volunteers N (default 650, at most 10000) --minutes M (5)
//          --moving F share of volunteers walking around (0.25); they send every --every S (30),
//          the others stand at their post and send every --still S (120).
//          --moving 1 is the worst case: everyone walking.
//          --leads (also open supervisor and captain desks; asks for the test password)
//          --base URL (http://127.0.0.1:3003) --env FILE (~/cphia-testdb/test.env)
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { SignJWT } from 'jose';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes('--' + name);
const N = Number(arg('volunteers', 650));
const minutes = Number(arg('minutes', 5));
const every = Number(arg('every', 30)) * 1000;
const still = Number(arg('still', 120)) * 1000;
const moving = Number(arg('moving', 0.25));
const base = new URL(arg('base', 'http://127.0.0.1:3003'));
const envFile = arg('env', join(homedir(), 'cphia-testdb', 'test.env'));
const stop = (m) => {
  console.error('STOP: ' + m);
  process.exit(1);
};

if (!['127.0.0.1', 'localhost'].includes(base.hostname)) stop('Only a local test app is allowed.');
if (!(N >= 1 && N <= 10000) || !(minutes > 0 && minutes <= 120) || every < 10000 || still < every || !(moving >= 0 && moving <= 1))
  stop('Check the options.');
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split('\n')
    .map((l) => l.match(/^([A-Z_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) stop('The test env does not point at a local database.');
const secret = new TextEncoder().encode(env.PORTAL_SESSION_SECRET || env.ADMIN_SESSION_SECRET || '');
if (!secret.length) stop('No session secret in ' + envFile);

// ---- Measurements ----
const stats = new Map();
const note = (name, ms, status) => {
  const s = stats.get(name) || { times: [], codes: {} };
  s.times.push(ms);
  s.codes[status] = (s.codes[status] || 0) + 1;
  stats.set(name, s);
};
const pct = (xs, p) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
};
function report(title) {
  console.log('\n== ' + title);
  for (const [name, s] of stats) {
    const ok = Object.entries(s.codes).filter(([c]) => c.startsWith('2')).reduce((n, [, v]) => n + v, 0);
    console.log(
      `${name.padEnd(14)} n=${String(s.times.length).padStart(6)}  ok=${((100 * ok) / s.times.length).toFixed(1)}%  ` +
        `p50=${pct(s.times, 50)}ms  p95=${pct(s.times, 95)}ms  p99=${pct(s.times, 99)}ms  codes=${JSON.stringify(s.codes)}`,
    );
  }
}
async function call(name, path, cookie, body) {
  const t = Date.now();
  let status = 'network';
  let json = null;
  try {
    const r = await fetch(new URL(path, base), {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = String(r.status);
    json = await r.json().catch(() => null);
  } catch {
    /* counted as network */
  }
  note(name, Date.now() - t, status);
  return { status, json };
}

// ---- Simulated volunteers ----
const AICC = { lat: 9.0240862, lng: 38.851157 };
const near = () => {
  const a = Math.random() * 2 * Math.PI, d = Math.random() * 60;
  return {
    lat: AICC.lat + (d * Math.sin(a)) / 111195,
    lng: AICC.lng + (d * Math.cos(a)) / 109820,
    accuracy: 10 + Math.round(Math.random() * 20),
    captured: Date.now(),
  };
};
const until = Date.now() + minutes * 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function volunteer(i) {
  const code = 'TEST-L' + String(i).padStart(5, '0');
  // A fixed share walks around (every 30 s); the rest stand at their post (every 120 s).
  const gap = (i % 1000) / 1000 < moving ? every : still;
  const uuid = ids.get(code);
  if (!uuid) return note('setup', 0, 'missing');
  const token = await new SignJWT({ registrationId: code, email: 'load' + i + '@cphia-test.invalid', fullName: 'Load Volunteer ' + i })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(uuid)
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(secret);
  const cookie = 'cphia_portal_session=' + token;
  await sleep(Math.random() * gap); // spread volunteers over one interval
  const first = await call('portal-board', '/api/tracking?view=portal', cookie);
  const row = first.json?.rows?.[0];
  if (!row) return note('setup', 0, 'no-shift');
  await call('share-start', '/api/tracking?view=portal', cookie, {
    action: 'share', id: row.id, consent: true, foreground: !row.pending, check: row.pending?.id,
    fix: near(), shiftSharing: true, replay: false,
  });
  while (Date.now() < until) {
    await sleep(gap * (0.9 + Math.random() * 0.2));
    if (Date.now() >= until) break;
    await call('share', '/api/tracking?view=portal', cookie, { action: 'share', id: row.id, consent: true, foreground: true, fix: near() });
  }
}

// ---- Optional desks: supervisor and captains watching while volunteers share ----
async function ask(question) {
  // Read the password without echoing it.
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (text) => text.includes(question) && process.stdout.write(text);
  const answer = await new Promise((r) => rl.question(question, r));
  rl.close();
  process.stdout.write('\n');
  return answer;
}
async function desk(email, password) {
  const form = new FormData();
  form.set('email', email);
  form.set('password', password);
  const r = await fetch(new URL('/api/admin/login', base), { method: 'POST', body: form });
  const cookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  if (!r.ok || !cookie) return note('desk-login', 0, String(r.status));
  while (Date.now() < until) {
    await call('desk-board', '/api/tracking?view=desk', cookie);
    await sleep(15000);
  }
}

// Registration uuids for the load volunteers, from the local test API (service key, local only).
const ids = new Map();
{
  // The local API returns at most 1000 rows per request.
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + '/rest/v1/registrations?select=id,registration_id' +
      '&registration_id=like.TEST-L*&order=registration_id&limit=1000&offset=' + offset, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY },
    });
    if (!r.ok) stop('Could not read the load volunteers. Run the load seed first.');
    const page = await r.json();
    for (const v of page) ids.set(v.registration_id, v.id);
    if (page.length < 1000) break;
  }
  if (ids.size < N) stop(`Only ${ids.size} load volunteers seeded; run load-seed with at least ${N}.`);
}

const walking = Array.from({ length: N }, (_, i) => ((i + 1) % 1000) / 1000 < moving).filter(Boolean).length;
const rate = walking / (every / 1000) + (N - walking) / (still / 1000);
console.log(`Load test: ${N} volunteers (${walking} walking every ${every / 1000} s, ${N - walking} at their post every ${still / 1000} s, ≈${rate.toFixed(1)} readings/s), ${minutes} min, ${base.origin}`);
const desks = [];
if (flag('leads')) {
  const password = await ask('Test password (not shown): ');
  for (const email of ['supervisor@cphia-test.invalid', 'captain.a@cphia-test.invalid', 'captain.b@cphia-test.invalid', 'superadmin@cphia-test.invalid'])
    desks.push(desk(email, password));
}
const ticker = setInterval(() => report('so far · ' + new Date().toLocaleTimeString()), 30000);
await Promise.all([...Array.from({ length: N }, (_, i) => volunteer(i + 1)), ...desks]);
clearInterval(ticker);
report('final');
const share = stats.get('share');
const failed = share ? share.times.length - Object.entries(share.codes).filter(([c]) => c.startsWith('2')).reduce((n, [, v]) => n + v, 0) : 0;
console.log(share ? `\nReadings failed: ${failed} of ${share.times.length}. Paste this summary back into the chat.` : '\nNo readings were sent.');
