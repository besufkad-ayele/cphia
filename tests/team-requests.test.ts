// Supervisor team changes and admin approvals through the real routes.
// All HTTP is intercepted in this process. Never load the project's .env.local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

test('supervisors assign captains at once and request other changes; admins decide them', async () => {
  const original = global.fetch;
  const previous = { ...process.env };
  const sup = randomUUID(), cap = randomUUID(), adm = randomUUID(), team = randomUUID(), other = randomUUID();
  const member = randomUUID(), lead = randomUUID(), reg = randomUUID(), req = randomUUID();
  const roles: Record<string, { role: string; role_key: string; permissions: string[] }> = {
    [sup]: { role: 'admin', role_key: 'supervisor', permissions: ['teams', 'teams.view'] },
    [cap]: { role: 'admin', role_key: 'zone_captain', permissions: ['teams', 'teams.view'] },
    [adm]: { role: 'admin', role_key: 'desk', permissions: ['teams', 'teams.view', 'teams.edit'] },
  };
  const calls: string[] = [];
  let pending = true;
  Object.assign(process.env, {
    ADMIN_SESSION_SECRET: randomUUID(),
    NEXT_PUBLIC_SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
  });
  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split('/').pop()!;
    const method = init?.method || 'GET';
    const q = url.searchParams;
    const fields = q.get('select') || '';
    const head = (count: number) => new Response(null, { status: 200, headers: { 'content-range': '*/' + count } });
    switch (table) {
      case 'admins': {
        if (fields.startsWith('session_version')) return Response.json({ ...roles[q.get('id')!.slice(3)], status: 'active', session_version: 0 });
        if (q.get('role_key')) return Response.json(q.get('id') === 'eq.' + cap ? { id: cap } : null);
        return Response.json([]);
      }
      case 'admin_device_sessions': return Response.json({ id: 'device', revoked_at: null });
      case 'ops_activity_log': return Response.json(null, { status: 201 });
      case 'ops_teams': {
        // Only the space this supervisor runs, and only when the ownership filter names them.
        const owns = (q.get('or') || '').includes(sup) && q.get('id') === 'eq.' + team;
        return Response.json(owns ? { id: team, name: 'Hall', cohort_id: randomUUID(), required_count: 4, backup_count: 0 } : null);
      }
      case 'ops_team_members':
        if (method === 'DELETE') return calls.push('member.delete'), Response.json([]);
        if (q.get('team_id') === 'eq.' + team && q.get('id') === 'eq.' + member) return Response.json({ id: member });
        if (q.get('id')) return Response.json(null);
        return Response.json([{ id: member, registration_id: reg, captain_lead_id: null, assignment_role: 'primary', registrations: { registration_id: 'TEST-001', first_name: 'Test', last_name: 'One' } }]);
      case 'ops_team_leads':
        if (method === 'DELETE') return calls.push('lead.delete:' + q.get('id')), Response.json([]);
        if (fields.includes('ops_teams!inner')) return Response.json([]); // captain role conflict check
        if (q.get('id')) return Response.json(q.get('id') === 'eq.' + lead ? { id: lead } : null);
        return Response.json([{ id: lead, admin_id: cap, role: 'zone_captain', admins: { full_name: 'Captain A' } }]);
      case 'assign_captain':
        calls.push('assign:' + JSON.parse(String(init?.body)).p_lead);
        return Response.json(null);
      case 'ops_team_requests':
        if (method === 'HEAD') return head(0);
        if (method === 'POST') return calls.push('request:' + JSON.parse(String(init?.body)).kind), Response.json(null, { status: 201 });
        if (method === 'PATCH') {
          const change = JSON.parse(String(init?.body));
          calls.push('decide:' + change.status);
          if (!pending) return Response.json([]);
          pending = false;
          return Response.json([{ id: req }]);
        }
        if (q.get('id')) return Response.json(pending ? { id: req, team_id: team, kind: 'remove_captain', payload: { leadId: lead }, requested_by: sup } : null);
        return Response.json([]);
      default:
        throw Error('Unexpected request ' + method + ' ' + table);
    }
  };
  try {
    const { NextRequest } = await import('next/server');
    const { signAdminJwt, ADMIN_SESSION_COOKIE } = await import('../app/lib/admin/session');
    const supRoute = await import('../app/api/leadership/team/route');
    const admRoute = await import('../app/api/admin/team-requests/route');
    const cookie = async (id: string) =>
      ADMIN_SESSION_COOKIE + '=' + (await signAdminJwt({ id, email: 'x@example.invalid', role: 'admin', roleKey: roles[id].role_key, fullName: 'Test', sessionVersion: 0, sessionId: 'device', permissions: roles[id].permissions as never }));
    const [s, c, a] = await Promise.all([cookie(sup), cookie(cap), cookie(adm)]);
    const call = (handler: (r: InstanceType<typeof NextRequest>) => Promise<Response>, who: string, path: string, body?: unknown) =>
      handler(new NextRequest('http://localhost' + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie: who, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }));

    // Supervisor sees their own space with members and captains.
    const space = await (await call(supRoute.GET, s, '/api/leadership/team?team=' + team)).json();
    assert.equal(space.members[0].name, 'Test One');
    assert.equal(space.leads[0].name, 'Captain A');
    assert.equal((await call(supRoute.GET, s, '/api/leadership/team?team=' + other)).status, 404);
    assert.equal((await call(supRoute.GET, c, '/api/leadership/team?team=' + team)).status, 403, 'captains cannot manage');

    // Captain assignment is immediate.
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'assign', team, members: [member], lead })).status, 200);
    assert.deepEqual(calls.splice(0), ['assign:' + lead]);

    // Other changes become requests, only for this space and real people.
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'remove_captain', payload: { leadId: lead } })).status, 200);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'add_captain', payload: { adminId: cap, role: 'zone_captain' } })).status, 200);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'edit_space', payload: { requiredCount: 6 } })).status, 200);
    assert.deepEqual(calls.splice(0), ['request:remove_captain', 'request:add_captain', 'request:edit_space']);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'remove_volunteer', payload: { memberId: randomUUID() } })).status, 400);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'add_captain', payload: { adminId: randomUUID(), role: 'zone_captain' } })).status, 400);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team: other, kind: 'edit_space', payload: { name: 'X' } })).status, 403);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'request', team, kind: 'edit_space', payload: {} })).status, 400);
    assert.equal((await call(supRoute.POST, s, '/api/leadership/team', { action: 'assign', team: other, members: [member], lead })).status, 403);
    assert.deepEqual(calls.splice(0), [], 'refused requests write nothing');

    // Supervisors and captains cannot decide; admins can.
    assert.equal((await call(admRoute.POST, s, '/api/admin/team-requests', { id: req, decision: 'approve' })).status, 401);
    assert.equal((await call(admRoute.POST, a, '/api/admin/team-requests', { id: req, decision: 'approve' })).status, 200);
    assert.deepEqual(calls.splice(0), ['lead.delete:eq.' + lead, 'decide:approved'], 'approval runs the existing admin route first');
    assert.equal((await call(admRoute.POST, a, '/api/admin/team-requests', { id: req, decision: 'reject' })).status, 409, 'already decided');
  } finally {
    global.fetch = original;
    process.env = previous;
  }
});
