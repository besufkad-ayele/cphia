// All server requests use a fictional Supabase transport in this test process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';

test('Leadership enhancements: scan, handover, cover, cover_request, cover_decision, and captain role enforcement', async () => {
  const original = global.fetch;
  const previous = { ...process.env };
  const adminId = randomUUID();
  const teamId = randomUUID();
  const shiftId = randomUUID();
  const fromLeadId = randomUUID();
  const coverLeadId = randomUUID();
  const reqId = randomUUID();
  const volunteerId = randomUUID();

  const admin = {
    id: adminId,
    email: 'lead@example.invalid',
    full_name: 'Test Lead',
    role: 'admin',
    role_key: 'zone_captain',
    status: 'active',
    session_version: 0,
    permissions: ['teams.view', 'teams.edit', 'attendance.view', 'attendance.mark', 'attendance.submit'],
  };

  let lastRpc = '';
  let handoverInserted = false;
  let coverRequestInserted = false;
  let coverDecisionUpdated = false;

  process.env.ADMIN_SESSION_SECRET = randomUUID();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';

  global.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split('/').pop() || '';
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

    switch (table) {
      case 'verify_admin_login':
        return Response.json([admin]);
      case 'admins':
        if (url.searchParams.get('id')?.includes('non-captain')) {
          return Response.json({ id: 'non-captain', full_name: 'Desk Staff', email: 'staff@example.invalid', status: 'active', role_key: 'viewer' });
        }
        return Response.json([admin]);
      case 'admin_device_sessions':
        return Response.json([{ id: 'device', revoked_at: null }]);
      case 'ops_activity_log':
        return Response.json(null);
      case 'ops_teams':
        return Response.json({ id: teamId, name: 'Main Hall', supervisor_admin_id: null, co_supervisor_admin_id: null });
      case 'ops_shifts':
        return Response.json({ id: shiftId, team_id: teamId, kind: 'ops' });
      case 'leadership_scope':
        return Response.json({ team_id: teamId });
      case 'ops_team_leads':
        return Response.json({ id: fromLeadId });
      case 'ops_shift_handovers':
        if (method === 'POST') handoverInserted = true;
        return Response.json(method === 'POST' ? null : []);
      case 'ops_cover_requests':
        if (method === 'POST') {
          coverRequestInserted = true;
          return Response.json(null);
        }
        if (method === 'PATCH') {
          coverDecisionUpdated = true;
          return Response.json(null);
        }
        return Response.json({
          id: reqId,
          team_id: teamId,
          requester_lead_id: fromLeadId,
          proposed_lead_id: coverLeadId,
          until_at: new Date(Date.now() + 3600_000).toISOString(),
          status: 'pending',
        });
      case 'lead_scan_attendance':
        lastRpc = 'lead_scan_attendance';
        return Response.json({ id: volunteerId, code: 'CPHIA-26-000123', name: 'Test Volunteer', status: 'present', alreadyMarked: false });
      case 'lead_assign_cover':
        lastRpc = 'lead_assign_cover';
        return Response.json(5);
      case 'lead_roster':
        return Response.json([{ id: teamId, name: 'Main Hall', event: 'EV', members: [], shifts: [] }]);
      default:
        throw Error('Unexpected query to ' + table);
    }
  };

  try {
    const { POST: login } = await import('../app/api/admin/login/route');
    const { POST: leadPost } = await import('../app/api/leadership/route');
    const { POST: assignLead } = await import('../app/api/admin/teams/[id]/leads/route');
    const base = 'http://localhost';

    const signIn = async () => {
      const form = new FormData();
      form.set('email', admin.email);
      form.set('password', 'fictional');
      const res = await login(new NextRequest(base + '/api/admin/login', { method: 'POST', body: form }));
      return res.headers.get('set-cookie')!.split(';')[0];
    };

    const sendLead = (cookie: string, body: object) =>
      leadPost(
        new NextRequest(base + '/api/leadership', {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );

    // 1. Zone captain flow
    let cookie = await signIn();

    const scanRes = await sendLead(cookie, { action: 'scan', shift: shiftId, code: 'CPHIA-26-000123' });
    assert.equal(scanRes.status, 200);
    assert.equal(lastRpc, 'lead_scan_attendance');
    assert.equal((await scanRes.json()).result.status, 'present');

    const badScan = await sendLead(cookie, { action: 'scan', shift: shiftId, code: 'NOT-AN-ID' });
    assert.equal(badScan.status, 400);

    const handoverRes = await sendLead(cookie, {
      action: 'handover',
      team: teamId,
      shift: shiftId,
      category: 'supplies',
      note: 'Need 20 extra lanyards.',
    });
    assert.equal(handoverRes.status, 200);
    assert.equal(handoverInserted, true);

    // Captain cannot directly assign cover
    const forbiddenCover = await sendLead(cookie, {
      action: 'cover',
      team: teamId,
      fromLead: fromLeadId,
      coverLead: coverLeadId,
      until: new Date(Date.now() + 3600_000).toISOString(),
    });
    assert.equal(forbiddenCover.status, 403);

    // Captain cannot submit past cover request
    const pastReq = await sendLead(cookie, {
      action: 'cover_request',
      team: teamId,
      proposedLead: coverLeadId,
      until: new Date(Date.now() - 3600_000).toISOString(),
      reason: 'Stepping away',
    });
    assert.equal(pastReq.status, 400);

    // Valid captain cover request
    const reqRes = await sendLead(cookie, {
      action: 'cover_request',
      team: teamId,
      proposedLead: coverLeadId,
      until: new Date(Date.now() + 3600_000).toISOString(),
      reason: 'Medical check',
    });
    assert.equal(reqRes.status, 200);
    assert.equal(coverRequestInserted, true);

    // 2. Supervisor flow
    admin.role_key = 'supervisor';
    cookie = await signIn();

    const coverRes = await sendLead(cookie, {
      action: 'cover',
      team: teamId,
      fromLead: fromLeadId,
      coverLead: coverLeadId,
      until: new Date(Date.now() + 3600_000).toISOString(),
    });
    assert.equal(coverRes.status, 200);
    assert.equal(lastRpc, 'lead_assign_cover');

    const decisionRes = await sendLead(cookie, {
      action: 'cover_decision',
      requestId: reqId,
      decision: 'approved',
      coverLead: coverLeadId,
    });
    assert.equal(decisionRes.status, 200);
    assert.equal(coverDecisionUpdated, true);

    // 3. Reject non-captain role_key on /api/admin/teams/[id]/leads (as super_admin)
    admin.role = 'super_admin';
    admin.role_key = 'super_admin';
    cookie = await signIn();
    const badLeadRole = await assignLead(
      new NextRequest(base + '/api/admin/teams/' + teamId + '/leads', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ adminId: 'non-captain', role: 'zone_captain' }),
      }),
      { params: Promise.resolve({ id: teamId }) },
    );
    assert.equal(badLeadRole.status, 400);
    assert.equal((await badLeadRole.json()).error, 'INVALID_ROLE');
  } finally {
    global.fetch = original;
    process.env = previous;
  }
});
