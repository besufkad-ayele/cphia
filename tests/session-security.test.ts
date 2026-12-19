import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';

test('admin permissions and tracked devices are rechecked on every request', async () => {
  const fetchBefore = global.fetch,
    env = { ...process.env };
  const admin = {
    id: randomUUID(),
    role: 'admin',
    role_key: 'admin',
    status: 'active',
    email: 'test@example.invalid',
    permissions: ['alerts.manage'],
    session_version: 0,
  };
  const device = { id: randomUUID(), revoked_at: null as string | null };
  let unavailable = false, conflict = false;
  process.env.ADMIN_SESSION_SECRET = randomUUID();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fictional';
  global.fetch = async (input) => {
    const name = new URL(input instanceof Request ? input.url : String(input)).pathname.split('/').pop();
    if (name === 'ops_team_leads') return Response.json(conflict ? [{ team_id: 'demo' }] : []);
    if (name === 'admin_device_sessions')
      return unavailable ? Response.json({ message: 'offline' }, { status: 400 }) : Response.json([device]);
    if (name === 'admins' || name === 'verify_admin_login') return Response.json([admin]);
    if (name === 'ops_activity_log') return Response.json(null);
    throw Error('Unexpected test request');
  };
  try {
    const { POST } = await import('../app/api/admin/login/route');
    const { verifyAdminSession, verifyAdminJwt } = await import('../app/lib/admin/session');
    const login = async (site = 'same-origin') => {
      const body = new FormData();
      body.set('email', admin.email);
      body.set('password', 'practice');
      return POST(
        new NextRequest('http://localhost/api/admin/login', {
          method: 'POST',
          body,
          headers: { 'sec-fetch-site': site },
        }),
      );
    };
    assert.equal((await login('cross-site')).status, 403);
    const response = await login();
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')!.split(';')[0];
    const check = () =>
      verifyAdminSession(new NextRequest('http://localhost/api/admin/alerts', { headers: { cookie } }));
    assert.deepEqual((await check())?.permissions, ['alerts.manage', 'alerts']);
    admin.permissions = ['volunteers.access.read'];
    const request = () =>
      new NextRequest('http://localhost/api/admin/registrations', { headers: { cookie } });
    const routes = await import('../app/api/admin/registrations/[id]/route');
    const context = { params: Promise.resolve({ id: randomUUID() }) };
    assert.equal((await routes.PATCH(request(), context)).status, 403);
    assert.equal((await routes.DELETE(request(), context)).status, 403);
    const create = await import('../app/api/admin/registrations/route');
    conflict = true;
    assert.equal((await create.GET(request())).status, 401);
    const blocked = await login();
    assert.equal(blocked.status, 403);
    assert.equal(blocked.headers.get('set-cookie'), null);
    conflict = false;
    assert.equal((await create.POST(request())).status, 403);
    const upload = await import('../app/api/admin/registrations/upload-intent/route');
    assert.equal((await upload.POST(request())).status, 403);
    admin.permissions = ['volunteers.access.update'];
    assert.equal((await routes.DELETE(request(), context)).status, 403);
    const report = await import('../app/api/admin/registrations/export/route');
    assert.equal((await report.GET(request())).status, 403);
    admin.permissions = [];
    assert.deepEqual((await check())?.permissions, []);
    const token = (await login()).headers.get('set-cookie')!.split(';')[0].split('=')[1];
    assert.deepEqual((await verifyAdminJwt(token))?.permissions, []);
    device.revoked_at = new Date().toISOString();
    assert.equal(await check(), null);
    device.revoked_at = null;
    unavailable = true;
    assert.equal(await check(), null);
    const failed = await login();
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('set-cookie'), null);
  } finally {
    global.fetch = fetchBefore;
    process.env = env;
  }
});

test('sign-in limits normalize identity and reset after a minute', async () => {
  const { loginLimit, reserveLogin } = await import('../app/lib/login-limit');
  for (let i = 0; i < 10; i++) assert.equal(await loginLimit('admin', 'user@example.invalid'), undefined);
  const limited = await loginLimit('admin', ' USER@example.invalid ');
  assert.equal(limited?.status, 429);
  assert.ok(Number(limited?.headers.get('retry-after')) > 0);
  assert.equal(await loginLimit('portal', 'user@example.invalid'), undefined);
  for (let i = 0; i < 10; i++) assert.equal(reserveLogin('clock', 0), 0);
  assert.equal(reserveLogin('clock', 59000), 1);
  assert.equal(reserveLogin('clock', 60000), 0);
});
