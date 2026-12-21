// Exercise the alerts API boundary with fictional sessions. The double deliberately
// returns all incident rows to exercise the final server-side visibility checks.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');
const fs = require('node:fs');
const model = require('../app/lib/alerts/model.ts');
const uuid = () => crypto.randomUUID();
const team = uuid(),
  safe = uuid(),
  medical = uuid(),
  captain = uuid(),
  boss = uuid(),
  admin = uuid(),
  vol = uuid();
const tables = {
  leadership_scope: [{ team_id: team, registration_id: vol, admin_id: captain, captain_id: captain }],
  registrations: [{ id: vol, review_status: 'approved', phone: 'practice' }],
  admins: [{ id: captain, role: 'admin', role_key: 'zone_captain', permissions: ['alerts.view'] }],
  ops_team_members: [{ team_id: team }],
  ops_cohort_members: [],
  ops_teams: [{ id: team, name: 'Hall B', cohort_id: 'aicc', supervisor_admin_id: captain }],
  ops_shifts: [],
  alert_coordination: [],
  alert_incidents: [],
  alert_settings: [],
  alert_responders: [
    { admin_id: safe, responsibility: 'Safeguarding', critical_closer: true },
    { admin_id: medical, responsibility: 'Medical' },
  ].map((r) => ({ ...r, admins: { full_name: r.responsibility, permissions: ['alerts.view'] } })),
};
const filters = [];
const db = {
  from(table) {
    let rows = tables[table],
      updates;
    assert.ok(rows);
    return {
      select() {
        return this;
      },
      match(filter) {
        rows = rows.filter(row => Object.entries(filter).every(([k,v]) => row[k] === v));
        return this;
      },
      order() {
        return this;
      },
      in() {
        return this;
      },
      or(filter) {
        filters.push(table + ' ' + filter);
        return this;
      },
      neq() {
        return this;
      },
      eq(k, v) {
        if (k === 'id' || k === 'revision') rows = rows.filter((row) => row[k] === v);
        return this;
      },
      range() {
        return this;
      },
      insert(row) {
        if (rows.some((r) => r.id === row.id)) return { error: { code: '23505' } };
        rows.push({ ...row, revision: 1 });
        return { data: null };
      },
      update(row) {
        updates = row;
        return this;
      },
      upsert(row) {
        rows.push(row);
        return { data: null };
      },
      maybeSingle() {
        if (updates && rows[0]) Object.assign(rows[0], updates);
        return { data: rows[0] };
      },
      then(resolve) {
        resolve({ data: rows });
      },
    };
  },
};
const dependencies = {
  '../request-body': require('../app/lib/request-body.ts'),
  '../admin/leadership': require('../app/lib/admin/leadership.ts'),
  './dispatch': { preferences: () => undefined },
  './model': model,
  '../tracking/history': require('../app/lib/tracking/history.ts'),
  '@/app/lib/supabase/server': { getSupabaseAdmin: () => db },
  '@/app/lib/admin/guard': {
    requireFeature: async (req) => {
      const id = req.headers.get('actor');
      return id
        ? {
            ok: true,
            session: {
              id,
              fullName: id,
              role: id === boss ? 'super_admin' : 'admin',
              roleKey: id === captain ? 'zone_captain' : 'admin',
              permissions: id === admin ? ['alerts.manage'] : ['alerts.view'],
            },
          }
        : { ok: false, error: new NextResponse(null, { status: 401 }) };
    },
  },
  '@/app/lib/admin/team-scope': {
    isTeamScopedLead: (s) => s.roleKey === 'zone_captain',
  },
  '@/app/lib/portal/session': {
    verifyPortalSession: async (req) =>
      req.headers.get('actor') === vol
        ? { registrationUuid: vol, fullName: 'Abebe', registrationId: 'SIM' }
        : null,
    portalUnauthorized: () => new NextResponse(null, { status: 401 }),
  },
  '@/app/lib/tracking/model': {},
};
const api = {};
const js = ts.transpileModule(fs.readFileSync('app/lib/alerts/server.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
new Function('require', 'exports', js)((name) => dependencies[name] ?? require(name), api);
const request = (actor, body, query = '', desk = actor !== vol) =>
  api.alertsRequest(
    new NextRequest('http://localhost/api/' + (desk ? 'admin' : 'portal') + '/alerts' + query, {
      headers: { actor, 'content-type': 'application/json' },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    }),
    desk,
  );
const inbox = async (actor) => (await (await request(actor)).json()).items;
test('Alert Center API lifecycle, role gates and sample isolation', async () => {
  const env = { ...process.env };
  try {
    process.env.TRACKING_MODE = 'sample';
    process.env.ALERT_CENTER = 'live';
    assert.equal((await request(vol)).status, 503);
    process.env.TRACKING_MODE = 'test';
    assert.equal((await request('')).status, 401);
    assert.equal((await request('', null, '', false)).status, 401);
    const input = {
      id: uuid(),
      action: 'Send',
      category: 'Medical emergency',
      priority: 'Critical',
      place: 'Hall',
      area: team,
      reporter: 'spoof',
    };
    assert.equal((await request(vol, input)).status, 200);
    assert.equal((await request(vol, input)).status, 200);
    for (const changes of [{point:{lat:9, lng:38}}, {callback:true}, {photo:'data:image/jpeg;base64,/9j/2Q=='}]) {
      assert.equal((await request(vol, {...input,...changes})).status,409);
    }
    assert.equal((await request(vol,{...input,id:uuid()},'?photo=1')).status,403);
    const bad = new NextRequest('http://localhost/api/portal/alerts', {
      method:'POST', headers:{actor:vol,'content-type':'application/json'},body:'{'
    });
    assert.equal((await api.alertsRequest(bad,false)).status,400);
    assert.equal((await request(vol, {...input, details:'a'.repeat(525000)})).status,413);
    assert.equal(tables.alert_incidents.length, 1);
    assert.equal(tables.alert_incidents[0].record.reporter, 'v:' + vol);
    assert.equal((await inbox(medical)).length, 1);
    assert.equal((await inbox(captain)).length, 1);
    tables.leadership_scope[0].registration_id = uuid();
    assert.equal((await inbox(captain)).length, 0);
    assert.notEqual((await request(captain, { id: input.id, action: 'Escalate', revision: 1 })).status, 200);
    tables.leadership_scope[0].registration_id = vol;
    assert.equal((await inbox(boss)).length, 0);
    const escalate = { id: input.id, action: 'Escalate', revision: 1 };
    assert.equal((await request(vol, escalate)).status, 400);
    assert.equal((await request(captain, escalate)).status, 200);
    assert.equal((await inbox(boss)).length, 1);
    const secret = {
      ...input,
      id: uuid(),
      place: '',
      priority: 'High',
      category: 'Sexual harassment',
      officer: 'a:' + safe,
      photo: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(399968),
    };
    assert.equal((await request(vol, secret)).status, 200);
    assert.equal((await inbox(safe))[0].name, 'Abebe');
    const query = '?photo=' + secret.id;
    for (const id of [admin, boss, medical, captain]) {
      assert.equal((await request(id, null, query)).status, 403);
      assert.ok(!(await inbox(id)).some((i) => i.confidential));
    }
    assert.equal((await request(safe, null, query)).headers.get('content-type'), 'image/jpeg');
    const map = await (await request(boss, null, '?map=1')).json();
    assert.equal(map.items.length, 1);
    const timing = await (await request(boss, null, '?shiftTiming=1')).json();
    assert.equal(timing.timings.length, 1);
    assert.deepEqual(Object.keys(timing.timings[0]).sort(), ['created','resolution','seconds','target','team']);
    assert.deepEqual((await (await request(safe,null,'?shiftTiming=1')).json()).timings,[]);
    assert.ok(!('name' in map.items[0]));
    assert.equal((await request(vol, { ...input, id: uuid(), expectedActor: 'v:other' })).status, 403);
    const emergency = { action: 'Broadcast', area: team, emergency: true, message: 'Team briefing' };
    assert.equal((await request(admin, emergency)).status, 400);
    assert.equal((await request(boss, emergency)).status, 200);
    assert.equal((await (await request(vol, null, '?summary=1')).json()).notices[0].message, 'Team briefing');
    assert.equal((await request(medical, { action: 'Availability', status: 'Off duty' })).status, 200);
    assert.equal((await request(vol, { ...input, id: uuid() })).status, 200);
    assert.equal((await inbox(medical)).length, 1);
    const settings = { action: 'Settings', settings: { phone: '', extra: [] } };
    assert.equal((await request(admin, settings)).status, 403);
    assert.equal((await request(boss, settings)).status, 200);
  } finally {
    process.env = env;
  }
});

test('A captain reads only alerts from their own teams', async () => {
  const env = { ...process.env };
  process.env.TRACKING_MODE = 'test';
  process.env.ALERT_CENTER = 'live';
  try {
  filters.length = 0;
  assert.equal((await request(captain)).status, 200);
  const reads = filters.filter((f) => f.startsWith('alert_incidents '));
  assert.ok(reads.includes('alert_incidents record->area->>id.in.("' + team + '"),record->>reporter.eq."a:' + captain + '"'), reads.join(' | '));
  filters.length = 0;
  await request(admin);
  assert.ok(!filters.some((f) => f.includes('record->area->>id')));
  } finally {
    process.env = env;
  }
});
