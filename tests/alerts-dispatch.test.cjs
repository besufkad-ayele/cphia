// The alert sender: reporters hear about their own alert, and supervisors are pushed when they join.
// No provider, device or database is contacted.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');

function load(file, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (k) => mocks[k] ?? require(k));
  return exports;
}
const model = load('app/lib/alerts/model.ts', {});
const min = 60000;
const team = { id: 'team-1', event: 'aicc', name: 'Hall B', active: true, hasLeads: true, hasCaptain: true, hasSupervisor: true };
const volunteer = { id: 'v:vol-1', name: 'Abebe', role: 'Volunteer', areas: [team] };
const captain = { id: 'a:cap-1', name: 'Abel', role: 'Zone captain', areas: [team] };

function setup({ incidents, optIns = [], admins = {}, scope = [] }) {
  const sent = [];
  const db = {
    from(table) {
      let rows = table === 'alert_incidents' ? incidents.map((record) => ({ record })) : [];
      const q = {
        select: () => q,
        in(k, vs) {
          if (k === 'record->>status') rows = rows.filter((r) => vs.includes(r.record.status));
          return q;
        },
        eq(k, v) {
          if (table === 'admins' && k === 'id') rows = admins[v] ? [admins[v]] : [];
          return q;
        },
        order: () => q,
        range: () => q,
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve) => resolve({ data: rows, error: null }),
      };
      return q;
    },
  };
  const dispatch = load('app/lib/alerts/dispatch.ts', {
    '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
    '@/app/lib/admin/permissions': { hasFeature: () => true },
    '../admin/leadership': {
      assignments: async () => scope,
      assignmentIndex: (rows) => new Set(rows.map((r) => r.team_id + ':v:' + r.registration_id)),
    },
    '@/app/lib/admin/team-scope': { isTeamScopedLead: (s) => s.roleKey === 'supervisor' },
    '@/app/lib/tracking/persistence': { withTracking: async (_scope, fn) => fn({ all: () => optIns }) },
    '@/app/lib/tracking/notify': { deliver: async (task, path) => sent.push({ ...task, path }) },
    '@/app/lib/drills/server': { drillTick: async () => {} },
    './model': model,
  });
  return { dispatch, sent };
}
const env = { ...process.env };
test.beforeEach(() => {
  process.env.ALERT_CENTER = 'live';
  process.env.TRACKING_MODE = 'live';
  process.env.ALERT_NOTIFICATIONS = 'live';
});
test.after(() => {
  process.env = env;
});

test('The volunteer is told their captain acknowledged, even if no staff opted in', async () => {
  const start = Date.now() - 2 * min;
  const alert = model.create(
    { action: 'Send', id: crypto.randomUUID(), area: team.id, category: 'Long queue', priority: 'Medium', place: 'Gate', recipient: 'Zone captain' },
    volunteer, model.defaultSettings, [], start,
  );
  const ack = model.change(alert, { id: alert.id, revision: 1, action: 'Acknowledge' }, captain, [], Date.now() - min);
  const { dispatch, sent } = setup({ incidents: [ack] });
  await dispatch.dispatchAlerts();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].person, 'v:vol-1');
  assert.equal(sent[0].path, '/portal/alerts');
  assert.match(sent[0].text, /^Abel acknowledged your alert ALT-/);
  assert.ok(!sent[0].text.includes('Long queue'));
});

test('A supervisor who opted in is pushed when an unanswered alert reaches them', async () => {
  const start = Date.now() - 3 * min;
  const alert = model.create(
    { action: 'Send', id: crypto.randomUUID(), area: team.id, category: 'Long queue', priority: 'Medium', place: 'Gate', recipient: 'Zone captain' },
    volunteer, model.defaultSettings, [], start,
  );
  const { dispatch, sent } = setup({
    incidents: [alert],
    optIns: ['a:sup-1'],
    admins: { 'sup-1': { role: 'admin', role_key: 'supervisor', permissions: ['alerts.view'], alert_responders: [] } },
    scope: [{ team_id: team.id, registration_id: 'vol-1', admin_id: 'sup-1' }],
  });
  await dispatch.dispatchAlerts();
  assert.deepEqual(sent.map((t) => [t.person, t.path]), [['a:sup-1', '/leadership?view=alerts']]);
});
