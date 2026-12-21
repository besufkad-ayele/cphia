// Zone proposals through the real tracking API in live mode.
// All HTTP is intercepted in this process. Never load the project's .env.local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('live API enforces zone proposals, reviews, spaces, notices and the posting indicator', async () => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'zones-live-'));
  const original = global.fetch;
  const previous = { ...process.env };
  const entries = new Map<string, [string, string, unknown]>();
  let revision = randomUUID();
  const telegram: string[] = [];
  let historyTable = false;
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const person = '201', supervisor = '202', captain = '203', operator = '204', otherCaptain = '205';
  const role = (id: string) =>
    id === captain || id === otherCaptain ? 'zone_captain' : id === supervisor ? 'supervisor' : 'desk';
  const shift = {
    id: 'shift', name: 'Test', team_id: 'team', shift_date: day, start_time: '00:00:00', end_time: '23:59:59',
    location: 'Hall', sector: 'Protocol',
    ops_teams: {
      name: 'Gate', sector: 'Protocol', status: 'active', supervisor_admin_id: supervisor, co_supervisor_admin_id: null,
      ops_team_leads: [{ admin_id: captain }, { admin_id: otherCaptain }], ops_team_members: [{ registration_id: person }],
    },
    ops_attendance: [{ registration_id: person, status: 'present', registrations: { first_name: 'Example', review_status: 'approved', registration_id: 'DEMO' } }],
  };
  Object.assign(process.env, {
    TRACKING_MODE: 'live',
    NEXT_PUBLIC_SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
    ADMIN_SESSION_SECRET: randomUUID(),
    TRACKING_APP_URL: 'https://test.invalid',
    TRACKING_BOT_TOKEN: 'sample',
    TRACKING_WEBHOOK_SECRET: randomUUID(),
    TRACKING_BOT_NAME: 'mock',
  });
  delete process.env.TRACKING_VAPID_PRIVATE;
  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'api.telegram.org') {
      const text = JSON.parse(String(init?.body));
      telegram.push(text.chat_id + ' ' + text.text);
      return Response.json({ ok: true });
    }
    assert.equal(url.hostname, 'unit.invalid');
    const table = url.pathname.split('/').pop(), fields = url.searchParams.get('select') || '';
    // Like a database without migration 050: the store falls back to whole-board commits.
    if (['tracking_read', 'tracking_write', 'tracking_save', 'tracking_changes', 'tracking_load'].includes(table!))
      return Response.json({ code: 'PGRST202', message: 'Could not find the function' }, { status: 404 });
    if (table === 'tracking_snapshot' || table === 'tracking_commit') {
      const args = JSON.parse(String(init?.body));
      if (table === 'tracking_snapshot') return Response.json({ revision, entries: [...entries.values()] });
      if (revision !== args.p_revision) return Response.json(false);
      for (const item of args.p_changes) {
        const id = JSON.stringify(item.slice(0, 2));
        if (item.length === 2) entries.delete(id);
        else entries.set(id, item);
      }
      revision = randomUUID();
      return Response.json(true);
    }
    assert.equal(init?.method || 'GET', 'GET', 'zone work never writes outside the tracking store');
    if (table === 'ops_shifts') return Response.json([shift]);
    if (table === 'ops_team_members')
      return Response.json(shift.ops_teams.ops_team_members.map((m) => ({ team_id: shift.team_id, ...m })));
    if (table === 'ops_attendance')
      return Response.json(shift.ops_attendance.map((m) => ({ shift_id: shift.id, checked_in_at: null, ...m })));
    if (table === 'leadership_scope') {
      const rows = [captain, supervisor].map((admin_id) => ({ admin_id, team_id: 'team', registration_id: person, captain_id: captain, captain_name: 'Lead 203' }));
      const scoped = rows.filter((r) => !url.searchParams.has('admin_id') || url.searchParams.get('admin_id') === 'eq.' + r.admin_id);
      // The second captain leads in the same space but has no volunteers assigned.
      return Response.json(url.searchParams.get('admin_id') === 'eq.' + otherCaptain ? [] : scoped);
    }
    if (table === 'admin_device_sessions') return Response.json({ id: 'device' });
    if (table === 'ops_team_leads') return Response.json([]);
    if (table === 'ops_teams') {
      if (fields === 'id,name') {
        const all = [{ id: 'team', name: 'Gate' }, { id: 'empty', name: 'East hall (no shifts yet)' }];
        const allowed = url.searchParams.get('id');
        return Response.json(allowed ? all.filter((t) => allowed.includes(t.id)) : all);
      }
      if (fields.startsWith('supervisor_admin_id'))
        return Response.json({ supervisor_admin_id: supervisor, co_supervisor_admin_id: null });
    }
    if (table === 'tracking_zone_history')
      return historyTable
        ? Response.json([{ action: 'Created', actor: 'a:' + operator, changed_at: new Date().toISOString(), before: null, after: { id: 'old', team: 'team', name: 'Archived', points: [{ lat: 9, lng: 38 }], radius: 10 } }])
        : Response.json({ message: 'relation does not exist' }, { status: 404 });
    if (table === 'admins') {
      if (fields === 'id,full_name')
        return Response.json([supervisor, captain, otherCaptain].map((id) => ({ id, full_name: 'Lead ' + id })));
      if (fields === 'id,role,role_key,permissions')
        return Response.json([
          { id: operator, role: 'admin', role_key: 'desk', permissions: ['floor', 'floor.locations', 'floor.zones'] },
          { id: '299', role: 'admin', role_key: 'desk', permissions: ['floor', 'floor.locations'] },
          { id: supervisor, role: 'admin', role_key: 'supervisor', permissions: ['floor', 'floor.locations', 'floor.zones'] },
        ]);
      if (fields === 'id') return Response.json([{ id: supervisor }]);
      const id = url.searchParams.get('id')?.slice(3) || '';
      return Response.json({
        role: 'admin', role_key: role(id), status: 'active', session_version: 0,
        permissions: role(id) === 'desk' ? ['floor', 'floor.locations', 'floor.request', 'floor.zones'] : ['floor'],
      });
    }
    throw Error('Unexpected request ' + table + ' ' + fields);
  };
  try {
    const { NextRequest } = await import('next/server');
    const { signAdminJwt, ADMIN_SESSION_COOKIE } = await import('../app/lib/admin/session');
    const { signPortalJwt, PORTAL_SESSION_COOKIE } = await import('../app/lib/portal/session');
    const { GET, POST } = await import('../app/api/tracking/route');
    process.chdir(dir);
    const account = async (id: string) =>
      ADMIN_SESSION_COOKIE + '=' + (await signAdminJwt({
        id, email: 'test@example.invalid', role: 'admin', roleKey: role(id), fullName: 'Desk',
        sessionVersion: 0, sessionId: 'device', permissions: ['floor'],
      }));
    const [desk, sup, cap, cap2] = await Promise.all([operator, supervisor, captain, otherCaptain].map(account));
    const volunteer = PORTAL_SESSION_COOKIE + '=' + (await signPortalJwt({
      registrationUuid: person, registrationId: 'DEMO', email: 'v@example.invalid', fullName: 'Test',
    }));
    const api = (cookie: string, data?: unknown, query = '', view = 'desk') => {
      const request = new NextRequest('http://localhost/api/tracking?view=' + view + query, {
        headers: { cookie, 'content-type': 'application/json' },
        method: data ? 'POST' : 'GET',
        body: data ? JSON.stringify(data) : undefined,
      });
      return data ? POST(request) : GET(request);
    };
    const json = async (r: Response | Promise<Response>) => (await r).json();
    const centre = { lat: 9.0240862, lng: 38.851157 };
    const at = (east: number) => ({ lat: centre.lat, lng: centre.lng + east / 109820 });

    // Spaces: admins see every active space, leads only their own.
    assert.deepEqual((await json(api(desk, undefined, '&spaces=1'))).spaces.map((s: { id: string }) => s.id), ['team', 'empty']);
    const leadSpaces = await json(api(cap, undefined, '&spaces=1'));
    assert.deepEqual(leadSpaces.spaces.map((s: { id: string }) => s.id), ['team']);
    assert.equal(leadSpaces.propose, 'sub');
    assert.equal((await json(api(sup, undefined, '&spaces=1'))).propose, 'boundary');

    // Pre-event: an admin prepares a space that has no running shift.
    assert.equal((await api(desk, { action: 'zone', zone: { name: 'East', team: 'empty', points: [at(500)], radius: 40 } })).status, 200);
    assert.equal((await api(desk, { action: 'zone', zone: { name: 'Gate', team: 'team', points: [at(0)], radius: 100 } })).status, 200);
    assert.equal((await api(desk, { action: 'zone', zone: { name: 'Ghost', team: 'unknown', points: [at(0)], radius: 50 } })).status, 400);
    let board = await json(api(desk));
    const gate = board.zones.find((z: { name: string }) => z.name === 'Gate');
    assert.equal(board.zones.length, 2);
    assert.equal(board.propose, null);

    // Leads never manage directly.
    assert.equal((await api(sup, { action: 'zone', zone: { name: 'X', team: 'team', points: [at(0)], radius: 50 } })).status, 403);
    assert.equal((await api(cap, { action: 'deleteZone', zoneId: gate.id, version: 1 })).status, 403);
    // A captain with no assigned volunteers has no space to propose in.
    assert.equal((await api(cap2, { action: 'proposeZone', zone: { name: 'X', team: 'team', points: [at(10)], radius: 10, parent: gate.id } })).status, 403);

    // Volunteer shares a location inside the space, away from the planned posting.
    const me = (await json(api(volunteer, undefined, '', 'portal'))).rows[0];
    const fix = { ...at(-60), accuracy: 8, captured: Date.now() };
    assert.equal((await api(volunteer, { action: 'share', id: me.id, check: me.pending.id, consent: true, shiftSharing: true, fix }, '', 'portal')).status, 200);

    // Captain proposes a posting. The supervisor is told by Telegram, without places or names.
    entries.set(JSON.stringify(['telegram', 'a:' + supervisor]), ['telegram', 'a:' + supervisor, 7001]);
    entries.set(JSON.stringify(['telegram', 'a:' + operator]), ['telegram', 'a:' + operator, 7002]);
    entries.set(JSON.stringify(['telegram', 'a:' + captain]), ['telegram', 'a:' + captain, 7003]);
    const proposed = await json(api(cap, { action: 'proposeZone', zone: { name: 'Door 3', team: 'team', points: [at(50)], radius: 30, parent: gate.id } }));
    assert.ok(proposed.ok, proposed.message);
    assert.deepEqual(telegram, ['7001 A zone proposal needs your review. Open Live tracking. https://test.invalid/leadership?tab=map']);
    assert.equal((await json(api(sup))).zoneReviews, 1);
    assert.equal((await json(api(desk))).zoneReviews, 1, 'admins may decide early');
    assert.equal((await json(api(cap))).zoneReviews, 0);
    assert.equal((await json(api(cap))).rows.find((r: { role: string }) => r.role === 'Volunteer').posting, undefined, 'not active yet');

    // Supervisor endorses, admin approves.
    assert.equal((await api(sup, { action: 'reviewZone', zoneId: proposed.id, version: 1, decision: 'approve' })).status, 200);
    assert.ok(telegram.includes('7002 A zone proposal needs your review. Open Live tracking. https://test.invalid/admin/floor?tab=map'));
    assert.ok(telegram.includes('7003 A decision was made on your zone proposal. Open Live tracking. https://test.invalid/leadership?tab=map'));
    assert.equal(telegram.filter((t) => t.startsWith('7001')).length, 1, 'the reviewer is not told about their own decision');
    assert.equal((await api(sup, { action: 'reviewZone', zoneId: proposed.id, version: 2, decision: 'approve' })).status, 403);
    assert.equal((await api(desk, { action: 'reviewZone', zoneId: proposed.id, version: 2, decision: 'approve' })).status, 200);
    for (const t of telegram) assert.ok(!/Door|Gate|9\.0|38\.8/.test(t));

    // Indicator for the captain only. The verdict stays Inside.
    const mine = (await json(api(cap))).rows.find((r: { role: string }) => r.role === 'Volunteer');
    assert.equal(mine.posting, 'Off posting');
    assert.equal(mine.last.result, 'Inside');
    const theirs = (await json(api(sup))).rows.find((r: { role: string }) => r.role === 'Volunteer');
    assert.equal(theirs.posting, undefined);
    // The other captain cannot see this captain's posting.
    assert.ok(!(await json(api(cap2))).zones.some((z: { id: string }) => z.id === proposed.id));

    // History falls back to the working entries until migration 041 is applied, then uses it.
    board = await json(api(desk, undefined, '&history=1'));
    assert.deepEqual(board.zoneChanges.map((c: { action: string }) => c.action).sort(), ['Approved', 'Created', 'Created', 'Endorsed', 'Proposed']);
    // Supervisors see each volunteer's captain; captains and admins don't need it.
    const supBoard = await json(api(sup));
    assert.equal(supBoard.lead, 'supervisor');
    assert.equal(supBoard.rows.find((r: { role: string }) => r.role === 'Volunteer').captain, 'Lead 203');
    const capBoard = await json(api(cap));
    assert.equal(capBoard.lead, 'captain');
    assert.equal(capBoard.rows.find((r: { role: string }) => r.role === 'Volunteer').captain, undefined);
    assert.equal((await json(api(desk))).lead, undefined);
    // Schedule presets are accepted by the server's settings rules; leads can't change them.
    const { presets } = await import('../app/lib/tracking/attention');
    const { defaults } = await import('../app/lib/tracking/model');
    for (const p of Object.values(presets))
      assert.equal((await api(desk, { action: 'settings', settings: { ...defaults, ...p } })).status, 200);
    assert.equal((await api(sup, { action: 'settings', settings: { ...defaults, ...presets.Standard } })).status, 403);
    historyTable = true;
    board = await json(api(desk, undefined, '&history=1'));
    assert.deepEqual(board.zoneChanges.map((c: { action: string }) => c.action), ['Created']);
  } finally {
    process.chdir(cwd);
    global.fetch = original;
    process.env = previous;
  }
});
