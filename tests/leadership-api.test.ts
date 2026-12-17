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
      case 'admins': return Response.json([admin]);
      case 'admin_device_sessions': return Response.json([{ id: 'device', revoked_at: null }]);
      case 'ops_activity_log': return Response.json(null);
      case 'lead_roster':
        assert.deepEqual(JSON.parse(String(init?.body)), { p_actor: id });
        return Response.json(assigned ? [{ id: team, members: [{ id: person }], shifts: [{ id: shift }] }] : []);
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
    const board = await (await GET(read())).json();
    assert.equal(board.teams[0].members[0].id, person);
    assert.equal(board.submit, false);
    assert.equal((await send({ status: 'submit', shift, person: null })).status, 403);
    assert.equal(writes, 0);
    assert.equal((await send({ status: 'present', shift, person, actor: randomUUID() })).status, 200);
    assigned = false;
    assert.deepEqual((await (await GET(read())).json()).teams, []);
    admin.role_key = 'supervisor';
    assert.equal((await GET(read())).status, 401);
    assigned = true;
    cookie = await signIn();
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
