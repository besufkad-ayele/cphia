// Team messages follow the chain of command. Runs the real route logic on an in-memory database.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const next = require('next/server');

const id = () => crypto.randomUUID();
const event = id(), otherEvent = id(), team = id(), team2 = id(), foreign = id();
const [cap, cap2, idle, sup, desk, plain] = [id(), id(), id(), id(), id(), id()];
const [v1, v2, v3, v4] = [id(), id(), id(), id()];

let tables, failRecipients, delivered, later;
function reset() {
  failRecipients = false;
  delivered = [];
  later = [];
  tables = {
    // v1, v2 belong to captain cap; v3 to cap2; v4 has no captain. All in team, supervised by sup.
    leadership_scope: [
      ...[[v1, cap], [v2, cap], [v3, cap2]].flatMap(([r, c]) => [
        { team_id: team, registration_id: r, admin_id: c, captain_id: c },
        { team_id: team, registration_id: r, admin_id: sup, captain_id: c },
      ]),
      { team_id: team, registration_id: v4, admin_id: sup, captain_id: null },
    ],
    ops_teams: [
      { id: team, name: 'Hall B', cohort_id: event, status: 'active' },
      { id: team2, name: 'North gate', cohort_id: event, status: 'active' },
      { id: foreign, name: 'Elsewhere', cohort_id: otherEvent, status: 'active' },
    ],
    ops_cohorts: [{ id: event, code: 'CPHIA', name: 'CPHIA 2026' }],
    ops_team_leads: [
      { team_id: team, admin_id: cap, admins: { status: 'active', role_key: 'zone_captain' } },
      { team_id: team, admin_id: cap2, admins: { status: 'active', role_key: 'zone_captain' } },
      { team_id: team, admin_id: idle, admins: { status: 'active', role_key: 'zone_captain' } },
    ],
    training_directory: [
      ...[v1, v2, v3, v4].map((v) => ({ learner: 'v:' + v, cohort_id: event, role: 'Volunteer', teams: [team] })),
      { learner: 'v:' + id(), cohort_id: event, role: 'Volunteer', teams: [team2] },
      { learner: 'v:' + id(), cohort_id: otherEvent, role: 'Volunteer', teams: [foreign] },
      { learner: 'a:' + cap, cohort_id: event, role: 'Zone captain', teams: [team] },
      { learner: 'a:' + sup, cohort_id: event, role: 'Supervisor', teams: [team] },
    ],
    team_messages: [],
    team_message_recipients: [],
  };
}

const db = {
  from(table) {
    const rows = tables[table];
    assert.ok(rows, 'Unexpected table ' + table);
    let found = rows.slice(), patch, head = false, limit = Infinity, desc = false, orderKey;
    const done = () => {
      if (patch) found.forEach((r) => Object.assign(r, patch));
      let out = found.slice();
      if (orderKey) out.sort((a, b) => (a[orderKey] < b[orderKey] ? -1 : 1) * (desc ? -1 : 1));
      out = out.slice(0, limit);
      if (table === 'team_message_recipients')
        out = out.map((r) => ({ ...r, team_messages: tables.team_messages.find((m) => m.id === r.message_id) }));
      return head ? { data: null, count: found.length, error: null } : { data: structuredClone(out), error: null };
    };
    const q = {
      select(_cols, opts) {
        head = !!opts?.head;
        return q;
      },
      match(f) {
        found = found.filter((r) => Object.entries(f).every(([k, v]) => r[k] === v));
        return q;
      },
      eq(k, v) {
        const [rel, col] = k.split('.');
        found = found.filter((r) => (col ? r[rel]?.[col] === v : r[k] === v));
        return q;
      },
      in(k, vs) {
        const [rel, col] = k.split('.');
        found = found.filter((r) => vs.includes(col ? r[rel]?.[col] : r[k]));
        return q;
      },
      is(k, v) {
        found = found.filter((r) => (r[k] ?? null) === v);
        return q;
      },
      gte(k, v) {
        found = found.filter((r) => r[k] >= v);
        return q;
      },
      overlaps(k, vs) {
        found = found.filter((r) => r[k].some((x) => vs.includes(x)));
        return q;
      },
      order(k, o) {
        orderKey = k;
        desc = o?.ascending === false;
        return q;
      },
      limit(n) {
        limit = n;
        return q;
      },
      range(a, b) {
        found = found.slice(a, b + 1);
        return q;
      },
      insert(values) {
        if (table === 'team_message_recipients' && failRecipients) return { error: { code: 'XX000' } };
        const list = (Array.isArray(values) ? values : [values]).map((v) => ({
          id: id(),
          created_at: new Date().toISOString(),
          read_at: null,
          ...v,
        }));
        rows.push(...list);
        found = list;
        return Object.assign(q, { error: null });
      },
      update(values) {
        patch = values;
        return q;
      },
      delete() {
        patch = undefined;
        const del = () => {
          for (const r of found) rows.splice(rows.indexOf(r), 1);
          if (table === 'team_messages')
            tables.team_message_recipients = tables.team_message_recipients.filter((x) => !found.some((m) => m.id === x.message_id));
          return { error: null };
        };
        return { eq: (k, v) => ((found = found.filter((r) => r[k] === v)), del()) };
      },
      single: async () => ({ data: found[0], error: null }),
      maybeSingle: async () => ({ data: found[0] ?? null, error: null }),
      then: (resolve, reject) => Promise.resolve(done()).then(resolve, reject),
    };
    return q;
  },
  rpc(name, { p_ids }) {
    assert.equal(name, 'team_message_reads');
    return Promise.resolve({
      error: null,
      data: p_ids.map((m) => {
        const list = tables.team_message_recipients.filter((r) => r.message_id === m);
        return { message_id: m, total: list.length, seen: list.filter((r) => r.read_at).length };
      }),
    });
  },
};

function load(file, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (k) => mocks[k] ?? require(k));
  return exports;
}
const session = (who, roleKey, permissions = [], role = 'admin') => ({ id: who, fullName: roleKey + ' ' + who.slice(0, 4), role, roleKey, permissions });
const accounts = {
  [cap]: session(cap, 'zone_captain'),
  [sup]: session(sup, 'supervisor'),
  [desk]: session(desk, 'admin', ['broadcasts.send']),
  [plain]: session(plain, 'admin', ['teams.view']),
};
const model = load('app/lib/messages/model.ts', {});
const api = load('app/lib/messages/server.ts', {
  'next/server': { ...next, after: (fn) => later.push(fn) },
  '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
  '@/app/lib/admin/session': { verifyAdminSession: async (req) => accounts[req.headers.get('actor')] ?? null },
  '@/app/lib/portal/session': {
    verifyPortalSession: async (req) => (req.headers.get('volunteer') ? { registrationUuid: req.headers.get('volunteer') } : null),
    portalUnauthorized: () => next.NextResponse.json({}, { status: 401 }),
  },
  '@/app/lib/admin/leadership': load('app/lib/admin/leadership.ts', {}),
  '@/app/lib/supabase/read-all': load('app/lib/supabase/read-all.ts', {}),
  '@/app/lib/tracking/notify': { deliver: async (task, path) => delivered.push([task.person, path, task.text]) },
  '@/app/lib/admin/activity': { logActivity: async () => {} },
  './model': model,
});

async function desk_(who, body, status = 200, headers = {}) {
  const req = new next.NextRequest('http://localhost/api/admin/messages', {
    headers: { actor: who, 'content-type': 'application/json', ...headers },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const res = await api.deskMessages(req);
  const payload = await res.json();
  assert.equal(res.status, status, JSON.stringify(payload));
  return payload;
}
async function portal(volunteer, body, status = 200) {
  const req = new next.NextRequest('http://localhost/api/portal/messages', {
    headers: { volunteer: volunteer ?? '', 'content-type': 'application/json' },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const res = await api.portalMessages(req);
  const payload = await res.json();
  assert.equal(res.status, status, JSON.stringify(payload));
  return payload;
}
const reach = async (who, audience) => (await desk_(who, { action: 'preview', ...audience })).count;
const people = (message) => tables.team_message_recipients.filter((r) => r.message_id === message).map((r) => r.person).sort();

test.beforeEach(reset);

test('A captain reaches only the volunteers assigned to them', async () => {
  assert.equal(await reach(cap, { roles: ['Volunteers'] }), 2);
  const sent = await desk_(cap, { action: 'send', body: 'Water break at 3', roles: ['Volunteers'] });
  assert.deepEqual(people(sent.id), ['v:' + v1, 'v:' + v2].sort());
  await desk_(cap, { action: 'preview', roles: ['Zone captains'] }, 403);
  await desk_(cap, { action: 'preview', roles: ['Volunteers'], teams: [team2] }, 403);
});

test('A supervisor reaches all their volunteers and captains, including a captain with nobody yet, never themselves', async () => {
  const sent = await desk_(sup, { action: 'send', body: 'Briefing at 8', roles: ['Volunteers', 'Zone captains'] });
  assert.deepEqual(people(sent.id), ['v:' + v1, 'v:' + v2, 'v:' + v3, 'v:' + v4, 'a:' + cap, 'a:' + cap2, 'a:' + idle].sort());
  await desk_(sup, { action: 'preview', roles: ['Supervisors'] }, 403);
});

test('The event desk reaches an event, filtered by role and team, never another event', async () => {
  assert.equal(await reach(desk, { event, roles: ['Volunteers'] }), 5);
  assert.equal(await reach(desk, { event, roles: ['Volunteers'], teams: [team] }), 4);
  assert.equal(await reach(desk, { event, roles: ['Zone captains', 'Supervisors'] }), 2);
  await desk_(desk, { action: 'preview', event, roles: ['Volunteers'], teams: [foreign] }, 403);
  await desk_(desk, { action: 'preview', roles: ['Volunteers'] }, 403);
});

test('Volunteers read their messages; the sender sees who has seen it', async () => {
  const sent = await desk_(cap, { action: 'send', body: 'Water break at 3', roles: ['Volunteers'] });
  assert.equal((await portal(v3)).items.length, 0);
  const box = await portal(v1);
  assert.deepEqual([box.unread, box.items[0].body, box.items[0].read], [1, 'Water break at 3', false]);
  await portal(v1, { action: 'read', ids: [sent.id] });
  assert.equal((await portal(v1)).unread, 0);
  const view = await desk_(cap);
  assert.deepEqual([view.sent[0].seen, view.sent[0].total], [1, 2]);
  // Marking another person's message as read changes nothing for them.
  await portal(v3, { action: 'read', ids: [sent.id] });
  assert.equal((await portal(v2)).unread, 1);
});

test('Who may send: no permission, no session, cross-site and the hourly limit', async () => {
  await desk_(plain, { action: 'preview', roles: ['Volunteers'] }, 403);
  assert.equal((await desk_(plain)).kind, null);
  await desk_(id(), null, 401);
  await portal(null, null, 401);
  await desk_(cap, { action: 'send', body: 'x', roles: ['Volunteers'] }, 403, { 'sec-fetch-site': 'cross-site' });
  await desk_(cap, { action: 'send', body: '', roles: ['Volunteers'] }, 400);
  for (let i = 0; i < 30; i++) await desk_(cap, { action: 'send', body: 'm' + i, roles: ['Volunteers'] });
  await desk_(cap, { action: 'send', body: 'one more', roles: ['Volunteers'] }, 429);
});

test('A failed delivery list leaves no half-sent message behind', async () => {
  failRecipients = true;
  await desk_(sup, { action: 'send', body: 'Briefing', roles: ['Volunteers'] }, 503);
  assert.equal(tables.team_messages.length, 0);
});

test('Pushes go out only on a live server, with no message text on the lock screen', async () => {
  await desk_(cap, { action: 'send', body: 'Secret gate code', roles: ['Volunteers'] });
  assert.equal(later.length, 0);
  const env = process.env.TRACKING_MODE;
  process.env.TRACKING_MODE = 'live';
  try {
    await desk_(sup, { action: 'send', body: 'Secret gate code', roles: ['Volunteers', 'Zone captains'] });
    for (const job of later) await job();
  } finally {
    process.env.TRACKING_MODE = env;
  }
  assert.equal(delivered.length, 7);
  assert.ok(delivered.every(([, , text]) => !text.includes('Secret')));
  assert.deepEqual(delivered.find(([p]) => p === 'v:' + v1)[1], '/portal');
  assert.deepEqual(delivered.find(([p]) => p === 'a:' + cap)[1], '/leadership?view=messages');
});
