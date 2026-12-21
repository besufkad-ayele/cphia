// All server requests use a fictional Supabase transport in this test process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';

test('Leadership login, roster, role gates and revocation use fresh assignments and permissions', async () => {
  const original = global.fetch;
  const previous = { ...process.env };
  const id = randomUUID(), team = randomUUID(), shift = randomUUID(), person = randomUUID();
  const admin = {
    id, email: 'lead@example.invalid', full_name: 'Test lead', role: 'admin', role_key: 'zone_captain',
    status: 'active', session_version: 0,
    permissions: ['teams.view', 'attendance.view', 'attendance.mark','attendance.submit','teams.edit','volunteers'],
  };
  let assigned = true, writes = 0;
  process.env.ADMIN_SESSION_SECRET = randomUUID();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
  global.fetch = async (input, init) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname.split('/').pop();
    switch (path) {
      case 'verify_admin_login': return Response.json([admin]);
      case 'ops_team_leads': {
        const url = new URL(input instanceof Request ? input.url : String(input));
        // The supervisor's captain list. Role-conflict checks select team_id only.
        if (!url.searchParams.get('select')?.includes('admins!inner')) return Response.json([]);
        assert.equal(url.searchParams.get('team_id'), 'in.(' + team + ')');
        return Response.json([
          { team_id: team, role: 'zone_captain', admins: { full_name: 'Captain A' } },
          { team_id: team, role: 'co_zone_captain', admins: { full_name: 'Captain B' } },
        ]);
      }
      case 'admins': return Response.json([admin]);
      case 'admin_device_sessions': return Response.json([{ id: 'device', revoked_at: null }]);
      case 'ops_activity_log': return Response.json(null);
      case 'lead_roster':
        assert.deepEqual(JSON.parse(String(init?.body)), { p_actor: id });
        return Response.json(assigned ? [{ id: team, members: [{ id: person, captain: 'Captain A' }], shifts: [{ id: shift }] }] : []);
      case 'lead_attendance':
        assert.equal(JSON.parse(String(init?.body)).p_actor, id);
        writes++;
        return Response.json(null);
      default: throw Error('Unexpected query to ' + path);
    }
  };
  try {
    const { POST: login } = await import('../app/api/admin/login/route');
    const { GET, POST } = await import('../app/api/leadership/route');
    const { GET: candidates } = await import('../app/api/admin/teams/route');
    const { GET: history } = await import('../app/api/admin/teams/[id]/assignments/route');
    const { proxy } = await import('../proxy');
    const url = 'http://localhost';
    const signIn = async () => {
      const form = new FormData();
      form.set('email', admin.email);
      form.set('password', 'fictional');
      const response = await login(new NextRequest(url + '/api/admin/login', { method: 'POST', body: form }));
      assert.equal((await response.json()).redirectTo, '/leadership');
      return response.headers.get('set-cookie')!.split(';')[0];
    };
    let cookie = await signIn();
    const read = (path = '/api/leadership') => new NextRequest(url + path, { headers: { cookie } });
    const send = (body: object) => POST(new NextRequest(url + '/api/leadership', {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    assert.equal(new URL((await proxy(read('/admin'))).headers.get('location')!).pathname, '/leadership');
    assert.equal((await candidates(read('/api/admin/teams?mode=candidates'))).status, 401);
    assert.equal((await history(read(), { params: Promise.resolve({ id: team }) })).status, 401);
    const registrations = await import('../app/api/admin/registrations/route');
    assert.equal((await registrations.GET(read('/api/admin/registrations'))).status, 401);
    assert.equal(new URL((await proxy(read('/admin/volunteers'))).headers.get('location')!).pathname, '/leadership');
    process.env.TRACKING_MODE = 'sample';
    process.env.ALERT_CENTER = 'live';
    const board = await (await GET(read())).json();
    assert.equal(board.teams[0].members[0].id, person);
    assert.deepEqual(board.captains, {}, 'captains never receive the captain list');
    assert.equal(board.submit, false);
    assert.equal(board.live, false);
    assert.equal(board.practiceRole, null);
    assert.match(board.alertReason, /access/);
    admin.permissions.push('floor.view', 'alerts.view', 'courses.monitor');
    const sample = await (await GET(read())).json();
    assert.equal(sample.alerts, false);
    assert.equal(sample.live, false);
    assert.equal(sample.practiceRole, process.env.NODE_ENV === 'development' ? 'captain' : null);
    if (sample.practiceRole) assert.equal(sample.liveReason, null);
    else assert.match(sample.liveReason, /off/);
    assert.match(sample.alertReason, /off/);
    process.env.TRACKING_MODE = 'live';
    const enabled = await (await GET(read())).json();
    assert.ok(enabled.live && enabled.alerts && enabled.courses);
    assert.equal(enabled.liveReason, null);
    assert.equal(enabled.practiceRole, null);
    assert.equal(enabled.alertReason, null);
    process.env.ALERT_CENTER = 'off';
    assert.equal((await (await GET(read())).json()).alerts, false);
    process.env.ALERT_CENTER = 'live';
    assert.equal((await send({ status: 'submit', shift, person: null })).status, 403);
    assert.equal(writes, 0);
    assert.equal((await send({ status: 'present', shift, person, actor: randomUUID() })).status, 200);
    assigned = false;
    assert.deepEqual((await (await GET(read())).json()).teams, []);
    admin.role_key = 'supervisor';
    assert.equal((await GET(read())).status, 401);
    assigned = true;
    cookie = await signIn();
    process.env.TRACKING_MODE = 'sample';
    const practice = await (await GET(read())).json();
    assert.equal(practice.practiceRole, process.env.NODE_ENV === 'development' ? 'supervisor' : null);
    assert.equal(practice.live, false);
    process.env.TRACKING_MODE = 'live';
    const supervisor = await (await GET(read())).json();
    assert.ok(supervisor.alerts && supervisor.courses && supervisor.live);
    assert.deepEqual(supervisor.captains[team], [
      { name: 'Captain A', role: 'zone_captain', assigned: 1 },
      { name: 'Captain B', role: 'co_zone_captain', assigned: 0 },
    ]);
    assert.equal((await registrations.GET(read('/api/admin/registrations'))).status, 401);
    assert.equal((await send({ status: 'submit', shift, person: null })).status, 200);
    assert.equal(writes, 2);
    admin.permissions = ['teams.view'];
    assert.deepEqual((await (await GET(read())).json()).teams[0].shifts, []);
    assert.equal((await send({ status: 'present', shift, person })).status, 403);
    admin.status = 'inactive';
    assert.equal((await GET(read())).status, 401);
  } finally {
    global.fetch = original;
    process.env = previous;
  }
});

test('only a captain login can be added to an operational space as captain', async () => {
  const original = global.fetch;
  const previous = { ...process.env };
  const id = randomUUID(), team = randomUUID(), target = randomUUID();
  const admin = {
    id, email: 'manager@example.invalid', full_name: 'Practice manager', role: 'admin',
    role_key: 'desk', status: 'active', session_version: 0, permissions: ['teams.edit'],
  };
  let targetRole = 'desk', writes = 0;
  process.env.ADMIN_SESSION_SECRET = randomUUID();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    switch (url.pathname.split('/').pop()) {
      case 'admins': return Response.json([url.searchParams.get('id') === 'eq.' + target
        ? { ...admin, id: target, role_key: targetRole } : admin]);
      case 'admin_device_sessions': return Response.json([{ id: 'device', revoked_at: null }]);
      case 'ops_teams': return Response.json([{ id: team, name: 'Practice' }]);
      case 'ops_team_leads':
        if (init?.method === 'POST') writes++;
        return Response.json([]);
      case 'ops_activity_log': return Response.json(null);
      default: throw Error('Unexpected test request');
    }
  };
  try {
    const { signAdminJwt, ADMIN_SESSION_COOKIE } = await import('../app/lib/admin/session');
    const token = await signAdminJwt({ id, email: admin.email, role: 'admin', roleKey: 'desk',
      fullName: admin.full_name, sessionId: 'device', sessionVersion: 0, permissions: ['teams.edit'] });
    const { POST } = await import('../app/api/admin/teams/[id]/leads/route');
    const place = () => POST(new NextRequest('http://localhost/api/admin/teams/' + team + '/leads', {
      method: 'POST', headers: { cookie: ADMIN_SESSION_COOKIE + '=' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'zone_captain', adminId: target }),
    }), { params: Promise.resolve({ id: team }) });
    assert.equal((await place()).status, 400);
    targetRole = 'supervisor';
    assert.equal((await place()).status, 400);
    assert.equal(writes, 0);
    targetRole = 'zone_captain';
    assert.equal((await place()).status, 200);
    assert.equal(writes, 1);
  } finally {
    global.fetch = original;
    process.env = previous;
  }
});
