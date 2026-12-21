// Chain drills: the real chain is tested end to end on an in-memory database. Nothing is sent.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const next = require('next/server');

function load(file, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (k) => mocks[k] ?? require(k));
  return exports;
}
const model = load('app/lib/drills/model.ts', {});
const min = 60000;
const iso = (ms) => new Date(ms).toISOString();

test('Stages: captain first, supervisor after 2 minutes, admins after 5', () => {
  const t0 = Date.parse('2026-12-21T08:00:00Z');
  const l = { captain: 'c', supervisors: ['s'], checked_in_at: iso(t0), captain_at: null, supervisor_at: null };
  assert.equal(model.stage({ ...l, checked_in_at: null }, t0), 'not checked in');
  assert.equal(model.stage(l, t0 + 2 * min - 1), 'captain');
  assert.equal(model.stage(l, t0 + 2 * min), 'supervisor');
  assert.equal(model.stage(l, t0 + 5 * min), 'admins');
  assert.equal(model.stage({ ...l, captain: null }, t0), 'supervisor');
  assert.equal(model.stage({ ...l, captain: null, supervisors: [] }, t0), 'admins');
  assert.equal(model.stage({ ...l, captain_at: iso(t0 + 1000) }, t0 + 9 * min), 'answered');
  assert.ok(model.captainMayAnswer(l, 'c') && !model.captainMayAnswer(l, 's'));
  assert.ok(!model.supervisorMayAnswer(l, 's', t0 + min));
  assert.ok(model.supervisorMayAnswer(l, 's', t0 + 2 * min));
});

test('Coverage names every broken link and colours each team', () => {
  const t0 = Date.parse('2026-12-21T08:00:00Z');
  const link = (team, volunteer, captain, supervisors, extra = {}) => ({
    drill_id: 'd', team_id: team, volunteer, captain, supervisors,
    checked_in_at: null, captain_at: null, supervisor_at: null, ...extra,
  });
  const links = [
    // Hall B: perfect, captain answered in 40 s.
    link('hall', 'v1', 'abel', ['sara'], { checked_in_at: iso(t0), captain_at: iso(t0 + 40000) }),
    // North gate: captain silent, supervisor picked it up; one volunteer with no captain.
    link('gate', 'v2', 'miki', ['sam'], { checked_in_at: iso(t0), supervisor_at: iso(t0 + 3 * min) }),
    link('gate', 'v3', null, ['sam']),
    // Stage: no supervisor at all, and a check-in that reached admins.
    link('stage', 'v4', 'dawit', [], { checked_in_at: iso(t0) }),
  ];
  const names = {
    teams: new Map([['hall', 'Hall B'], ['gate', 'North gate'], ['stage', 'Main stage']]),
    admins: new Map([['abel', 'Abel'], ['miki', 'Miki'], ['dawit', 'Dawit'], ['sara', 'Sara'], ['sam', 'Sam']]),
  };
  const phones = new Set(['v:v1', 'v:v2', 'v:v4', 'a:abel', 'a:sara', 'a:sam', 'a:dawit']);
  const c = model.coverage(links, names, phones, t0 + 10 * min);
  assert.deepEqual(c.totals, { volunteers: 4, checkedIn: 3, byCaptain: 1, bySupervisor: 1, waiting: 0, reachedAdmins: 1 });
  assert.deepEqual(c.teams.map((t) => [t.name, t.status]), [['Main stage', 'red'], ['North gate', 'amber'], ['Hall B', 'green']]);
  assert.equal(c.teams.find((t) => t.id === 'hall').medianSeconds, 40);
  const gaps = c.gaps.map((g) => [g.teamName, g.kind, g.who ?? '', g.count]);
  for (const expected of [
    ['North gate', 'no captain', '', 1],
    ['North gate', 'captain without phone', 'Miki', 1],
    ['North gate', 'captain did not answer', 'Miki', 1],
    ['North gate', 'volunteers without phone', '', 1],
    ['Main stage', 'no supervisor', '', 1],
    ['Main stage', 'captain did not answer', 'Dawit', 1],
    ['Main stage', 'reached admins', '', 1],
  ])
    assert.ok(gaps.some((g) => JSON.stringify(g) === JSON.stringify(expected)), JSON.stringify(expected) + ' in ' + JSON.stringify(gaps));
  assert.ok(!gaps.some((g) => g[0] === 'Hall B'));
});

// ---------- API on an in-memory database ----------
const id = () => crypto.randomUUID();
const event = id(), team = id(), team2 = id();
const [cap, sup, desk, outsider] = [id(), id(), id(), id()];
const [v1, v2, v3] = [id(), id(), id()];
let tables, delivered, later, clock;
function reset() {
  delivered = [];
  later = [];
  tables = {
    ops_teams: [
      { id: team, name: 'Hall B', cohort_id: event, status: 'active' },
      { id: team2, name: 'North gate', cohort_id: event, status: 'active' },
    ],
    ops_cohorts: [{ id: event, code: 'CPHIA', name: 'CPHIA 2026' }],
    // v1, v2 in Hall B with captain cap and supervisor sup. v3 in North gate with nobody.
    training_directory: [
      { learner: 'v:' + v1, cohort_id: event, role: 'Volunteer', teams: [team] },
      { learner: 'v:' + v2, cohort_id: event, role: 'Volunteer', teams: [team] },
      { learner: 'v:' + v3, cohort_id: event, role: 'Volunteer', teams: [team2] },
    ],
    leadership_scope: [v1, v2].flatMap((r) => [
      { team_id: team, cohort_id: event, registration_id: r, admin_id: cap, role_key: 'zone_captain', captain_id: cap },
      { team_id: team, cohort_id: event, registration_id: r, admin_id: sup, role_key: 'supervisor', captain_id: cap },
    ]),
    admins: [{ id: cap, full_name: 'Abel' }, { id: sup, full_name: 'Sara' }],
    registrations: [v1, v2, v3].map((r, i) => ({ id: r, first_name: 'Volunteer', last_name: String(i + 1) })),
    tracking_entries: [{ kind: 'push', key: 'a:' + cap }],
    chain_drills: [],
    chain_drill_links: [],
  };
}
function matches(row, filters) {
  return filters.every((f) => f(row));
}
const db = {
  from(table) {
    const rows = tables[table];
    assert.ok(rows, 'Unexpected table ' + table);
    const filters = [];
    let patch, limit = Infinity, from = 0, to = Infinity, del = false;
    const get = (r, k) => k.split('.').reduce((o, p) => o?.[p], r);
    const run = () => {
      let found = rows.filter((r) => matches(table === 'chain_drill_links' ? { ...r, chain_drills: tables.chain_drills.find((d) => d.id === r.drill_id) } : r, filters));
      if (del) {
        for (const r of found) rows.splice(rows.indexOf(r), 1);
        if (table === 'chain_drills') tables.chain_drill_links = tables.chain_drill_links.filter((l) => !found.some((d) => d.id === l.drill_id));
        return { data: null, error: null };
      }
      if (patch) found.forEach((r) => Object.assign(r, patch));
      found = found.slice(from, Math.min(to + 1, from + 1000)).slice(0, limit);
      if (table === 'chain_drill_links') found = found.map((r) => ({ ...r, chain_drills: tables.chain_drills.find((d) => d.id === r.drill_id) }));
      return { data: structuredClone(found), error: null };
    };
    const q = {
      select: () => q,
      eq: (k, v) => (filters.push((r) => get(r, k) === v), q),
      in: (k, vs) => (filters.push((r) => vs.includes(get(r, k))), q),
      is: (k, v) => (filters.push((r) => (get(r, k) ?? null) === v), q),
      not: (k, op, v) => (assert.equal(op + v, 'isnull'), filters.push((r) => get(r, k) != null), q),
      gt: (k, v) => (filters.push((r) => get(r, k) > v), q),
      lte: (k, v) => (filters.push((r) => get(r, k) <= v), q),
      contains: (k, vs) => (filters.push((r) => vs.every((v) => get(r, k).includes(v))), q),
      order: () => q,
      limit: (n) => ((limit = n), q),
      range: (a, b) => ((from = a), (to = b), q),
      update: (v) => ((patch = v), q),
      delete: () => ((del = true), q),
      insert(values) {
        const list = (Array.isArray(values) ? values : [values]).map((v) =>
          table === 'chain_drills'
            ? { id: id(), started_at: iso(clock()), ended_at: null, ...v }
            : { checked_in_at: null, captain_at: null, supervisor_at: null, supervisor_called_at: null, admins_called_at: null, ...v },
        );
        rows.push(...list);
        filters.push((r) => list.includes(r));
        return Object.assign(q, { error: null });
      },
      single: async () => ({ data: run().data[0], error: null }),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  },
};
const t0 = Date.parse('2026-12-21T08:00:00Z');
let now = t0;
clock = () => now;
const RealDate = Date;
global.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [now]));
  }
  static now() {
    return now;
  }
};
const accounts = {
  [cap]: { id: cap, fullName: 'Abel', role: 'admin', roleKey: 'zone_captain', permissions: ['alerts.view'] },
  [sup]: { id: sup, fullName: 'Sara', role: 'admin', roleKey: 'supervisor', permissions: ['alerts.view'] },
  [desk]: { id: desk, fullName: 'Desk', role: 'admin', roleKey: 'admin', permissions: ['alerts.manage'] },
  [outsider]: { id: outsider, fullName: 'Other', role: 'admin', roleKey: 'admin', permissions: ['teams.view'] },
};
const api = load('app/lib/drills/server.ts', {
  'next/server': { ...next, after: (fn) => later.push(fn) },
  '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
  '@/app/lib/admin/session': { verifyAdminSession: async (req) => accounts[req.headers.get('actor')] ?? null },
  '@/app/lib/portal/session': {
    verifyPortalSession: async (req) => (req.headers.get('volunteer') ? { registrationUuid: req.headers.get('volunteer') } : null),
    portalUnauthorized: () => next.NextResponse.json({}, { status: 401 }),
  },
  '@/app/lib/admin/team-scope': load('app/lib/admin/team-scope.ts', {}),
  '@/app/lib/supabase/read-all': load('app/lib/supabase/read-all.ts', {}),
  '@/app/lib/tracking/notify': { deliver: async (task, path) => delivered.push([task.person, path, task.id]) },
  '@/app/lib/admin/activity': { logActivity: async () => {} },
  './model': model,
});
async function deskCall(who, body, status = 200, query = '') {
  const req = new next.NextRequest('http://localhost/api/admin/drills' + query, {
    headers: { actor: who, 'content-type': 'application/json' },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  });
  const res = await api.drillDesk(req);
  const payload = await res.json();
  assert.equal(res.status, status, JSON.stringify(payload));
  return payload;
}
async function portalCall(volunteer, post = false) {
  const req = new next.NextRequest('http://localhost/api/portal/drill', {
    headers: { volunteer, 'content-type': 'application/json' },
    ...(post ? { method: 'POST', body: '{}' } : {}),
  });
  return (await api.drillPortal(req)).json();
}
const env = { ...process.env };
test.beforeEach(() => {
  reset();
  now = t0;
  process.env.TRACKING_MODE = 'live';
});
test.after(() => {
  process.env = env;
  global.Date = RealDate;
});

test('A full drill: start, check in, captain answers, a silent captain climbs to the supervisor', async () => {
  await deskCall(cap, { action: 'start', event }, 403);
  await deskCall(outsider, { action: 'start', event }, 403);
  const started = await deskCall(desk, { action: 'start', event });
  assert.equal(started.volunteers, 3);
  await deskCall(desk, { action: 'start', event }, 409);
  const drill = started.id;
  const v3link = tables.chain_drill_links.find((l) => l.volunteer === v3);
  assert.deepEqual([v3link.captain, v3link.supervisors], [null, []]);
  // Start pushes go to every volunteer and lead in scope.
  for (const job of later.splice(0)) await job();
  assert.deepEqual(delivered.map((d) => d[0]).sort(), ['v:' + v1, 'v:' + v2, 'v:' + v3, 'a:' + cap, 'a:' + sup].sort());
  delivered.length = 0;

  assert.equal((await portalCall(v1)).checkedIn, false);
  await portalCall(v1, true);
  await portalCall(v2, true);
  for (const job of later.splice(0)) await job();
  // Both check-ins ask for the same push id, and the sender delivers each id only once.
  assert.deepEqual([...new Set(delivered.map((d) => d[0] + ' ' + d[2]))], ['a:' + cap + ' drill:' + drill + ':checkin:' + cap]);

  let lead = await deskCall(cap);
  assert.deepEqual(lead.pending.map((p) => p.volunteer).sort(), [v1, v2].sort());
  assert.equal((await deskCall(sup)).pending.length, 0, 'the supervisor waits 2 minutes');
  assert.equal((await deskCall(cap, { action: 'answer', drill, volunteers: [v1] })).answered, 1);
  assert.equal((await portalCall(v1)).answeredBy, 'your captain');

  now = t0 + 2 * min + 1000;
  lead = await deskCall(sup);
  assert.deepEqual(lead.pending.map((p) => [p.volunteer, p.stage]), [[v2, 'supervisor']]);
  assert.equal((await deskCall(sup, { action: 'answer', drill, volunteers: [v1, v2] })).answered, 1);
  assert.equal((await portalCall(v2)).answeredBy, 'your supervisor');
  // The captain can no longer claim a check-in the supervisor answered.
  assert.equal((await deskCall(cap, { action: 'answer', drill, volunteers: [v2] })).answered, 0);

  const report = (await deskCall(desk)).shown.coverage;
  assert.deepEqual(report.totals, { volunteers: 3, checkedIn: 2, byCaptain: 1, bySupervisor: 1, waiting: 0, reachedAdmins: 0 });
  const kinds = report.gaps.map((g) => g.teamName + ': ' + g.kind);
  for (const k of ['North gate: no supervisor', 'North gate: no captain', 'Hall B: captain did not answer', 'Hall B: supervisor without phone'])
    assert.ok(kinds.includes(k), k + ' in ' + kinds.join(', '));
  assert.ok(!tables.alert_incidents, 'no alert incidents are created');
});

test('The timer calls the supervisor at 2 minutes and the drill admin at 5, once each', async () => {
  const { id: drill } = await deskCall(desk, { action: 'start', event });
  await portalCall(v1, true);
  delivered.length = 0;
  now = t0 + min;
  await api.drillTick(db, now);
  assert.deepEqual(delivered, []);
  now = t0 + 2 * min;
  await api.drillTick(db, now);
  await api.drillTick(db, now);
  assert.deepEqual(delivered.map((d) => d[0]), ['a:' + sup]);
  now = t0 + 5 * min;
  await api.drillTick(db, now);
  await api.drillTick(db, now);
  assert.deepEqual(delivered.map((d) => d[0]), ['a:' + sup, 'a:' + desk]);
  assert.equal(delivered[1][1], '/admin/alerts');
  await deskCall(desk, { action: 'end', drill });
  assert.equal((await portalCall(v1)).drill, null);
  await deskCall(cap, { action: 'answer', drill, volunteers: [v1] }, 409);
});

test('Drills end on their own after 30 minutes, and are off in practice mode', async () => {
  await deskCall(desk, { action: 'start', event, teams: [team] });
  assert.equal(tables.chain_drill_links.length, 2);
  now = t0 + 30 * min;
  assert.equal((await portalCall(v1)).drill, null);
  assert.equal((await deskCall(cap)).pending.length, 0);
  process.env.TRACKING_MODE = 'sample';
  await deskCall(desk, null, 503);
  assert.equal((await portalCall(v1)).drill, null);
});
