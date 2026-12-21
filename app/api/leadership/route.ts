import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logActivity } from '@/app/lib/admin/activity';
import { hasCapability, hasFeature } from '@/app/lib/admin/permissions';
import { setAdminCookie, signAdminJwt, verifyAdminSession } from '@/app/lib/admin/session';
import { canLeadSubmitAttendance, isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { normalizeRegistrationId } from '@/app/lib/public-status';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

const legacyInput = z.discriminatedUnion('status', [
  z.object({ shift: z.string().uuid(), person: z.string().uuid(), status: z.enum(['present', 'late', 'absent', 'excused']) }),
  z.object({ shift: z.string().uuid(), person: z.null(), status: z.literal('submit') }),
]);

const actionInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('scan'), shift: z.string().uuid(), code: z.string().trim().min(1).max(80) }),
  z.object({
    action: z.literal('handover'),
    team: z.string().uuid(),
    shift: z.string().uuid(),
    category: z.enum(['general', 'issue', 'vip', 'supplies', 'staffing']).default('general'),
    note: z.string().trim().min(1).max(2000),
  }),
  z.object({
    action: z.literal('cover'),
    team: z.string().uuid(),
    fromLead: z.string().uuid(),
    coverLead: z.string().uuid(),
    until: z.string().datetime(),
  }),
  z.object({
    action: z.literal('cover_request'),
    team: z.string().uuid(),
    proposedLead: z.string().uuid().nullable(),
    until: z.string().datetime(),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    action: z.literal('cover_decision'),
    requestId: z.string().uuid(),
    decision: z.enum(['approved', 'declined']),
    coverLead: z.string().uuid().optional(),
  }),
]);

function isMissingRelation(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message || '');
}

function isSupervisorRole(roleKey: string | null | undefined) {
  return roleKey === 'supervisor' || roleKey === 'co_supervisor';
}

async function handle(request: NextRequest) {
  const s = await verifyAdminSession(request, true);
  if (!s) return reply({ message: 'Please sign in again.' }, 401);
  if (!isTeamScopedLead(s) || !hasCapability(s, 'teams.view')) return reply({ message: 'Roster access required.' }, 403);
  const db = getSupabaseAdmin();
  const attendance = hasCapability(s, 'attendance.view');
  const mark = attendance && hasCapability(s, 'attendance.mark');
  const submit = attendance && canLeadSubmitAttendance(s) && hasCapability(s, 'attendance.submit');
  const supervisor = isSupervisorRole(s.roleKey);

  if (request.method === 'POST') {
    if (!request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site') return reply({}, 400);
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') return reply({}, 400);

    // New action-based requests
    if ('action' in rawBody) {
      const parsedAction = actionInput.safeParse(rawBody);
      if (!parsedAction.success) return reply({ message: 'Check the submitted fields and try again.' }, 400);
      const body = parsedAction.data;

      if (body.action === 'scan') {
        if (!mark) return reply({ message: 'Attendance marking permission required.' }, 403);
        const embedded = body.code.toUpperCase().match(/CPHIA-?26-?\d{6}/)?.[0];
        const code = normalizeRegistrationId(embedded || body.code);
        if (!code || !/^CPHIA-26-\d{6}$/.test(code)) {
          return reply({ message: 'Enter a valid volunteer ID (e.g. CPHIA-26-123456).' }, 400);
        }
        const { data, error } = await db.rpc('lead_scan_attendance', {
          p_actor: s.id,
          p_shift: body.shift,
          p_code: code,
          p_late_grace_minutes: 15,
        });
        if (error) {
          if (isMissingRelation(error) || error.code === 'PGRST202') {
            return reply({ message: 'Badge scanning requires migration 040. Please ask an administrator to apply it.' }, 503);
          }
          const msg = /Not assigned/i.test(error.message)
            ? 'That volunteer is not in your assigned roster for this space.'
            : /Volunteer not found/i.test(error.message)
              ? 'No volunteer matches that ID.'
              : /Volunteer not approved/i.test(error.message)
                ? 'Only approved volunteers can be checked in.'
                : 'Attendance sheet is unavailable or closed.';
          return reply({ message: msg }, 409);
        }
        await logActivity({
          actor: s,
          action: 'attendance.scan',
          summary: `Scanned ${(data as { code?: string })?.code || code} as ${(data as { status?: string })?.status || 'present'}`,
          entityType: 'shift',
          entityId: body.shift,
          metadata: { code },
          request,
        });
        return reply({ ok: true, result: data });
      }

      if (body.action === 'handover') {
        const { data: shiftRow, error: shiftErr } = await db
          .from('ops_shifts')
          .select('id, team_id, kind')
          .eq('id', body.shift)
          .eq('team_id', body.team)
          .maybeSingle();
        if (shiftErr || !shiftRow || shiftRow.kind !== 'ops') {
          return reply({ message: 'Shift not found for this operational space.' }, 404);
        }
        const { data: scopeRow } = await db
          .from('leadership_scope')
          .select('team_id')
          .eq('admin_id', s.id)
          .eq('team_id', body.team)
          .limit(1)
          .maybeSingle();
        if (!scopeRow) return reply({ message: 'You are not assigned to this operational space.' }, 403);

        const { error } = await db.from('ops_shift_handovers').insert({
          team_id: body.team,
          shift_id: body.shift,
          author_admin_id: s.id,
          category: body.category,
          note: body.note,
        });
        if (error) {
          if (isMissingRelation(error)) {
            return reply({ message: 'Handover notes require migration 040.' }, 503);
          }
          return reply({ message: 'Could not save handover note.' }, 500);
        }
        await logActivity({
          actor: s,
          action: 'shift.handover',
          summary: `Added ${body.category} handover note`,
          entityType: 'shift',
          entityId: body.shift,
          metadata: { teamId: body.team, category: body.category },
          request,
        });
        return reply({ ok: true });
      }

      if (body.action === 'cover') {
        if (!supervisor) return reply({ message: 'Only supervisors can assign temporary cover.' }, 403);
        const { data, error } = await db.rpc('lead_assign_cover', {
          p_actor: s.id,
          p_team: body.team,
          p_from_lead: body.fromLead,
          p_cover_lead: body.coverLead,
          p_until: body.until,
        });
        if (error) {
          if (isMissingRelation(error) || error.code === 'PGRST202') {
            return reply({ message: 'Self-service cover requires migration 040.' }, 503);
          }
          return reply({ message: 'Could not assign cover. Check the selected captains and end time.' }, 409);
        }
        await logActivity({
          actor: s,
          action: 'team.cover.assign',
          summary: `Assigned temporary cover (${String(data ?? 0)} volunteers)`,
          entityType: 'team',
          entityId: body.team,
          metadata: { fromLead: body.fromLead, coverLead: body.coverLead, until: body.until },
          request,
        });
        return reply({ ok: true, count: data });
      }

      if (body.action === 'cover_request') {
        if (supervisor) return reply({ message: 'Supervisors assign cover directly instead of requesting it.' }, 400);
        if (new Date(body.until).getTime() <= Date.now()) {
          return reply({ message: 'Cover end time must be in the future.' }, 400);
        }
        const { data: leadRow, error: leadErr } = await db
          .from('ops_team_leads')
          .select('id')
          .eq('team_id', body.team)
          .eq('admin_id', s.id)
          .maybeSingle();
        if (leadErr || !leadRow) return reply({ message: 'You are not a zone captain on this space.' }, 403);

        const { error } = await db.from('ops_cover_requests').insert({
          team_id: body.team,
          requester_lead_id: leadRow.id,
          proposed_lead_id: body.proposedLead,
          until_at: body.until,
          reason: body.reason,
        });
        if (error) {
          if (isMissingRelation(error)) {
            return reply({ message: 'Cover requests require migration 040.' }, 503);
          }
          return reply({ message: 'Could not submit cover request.' }, 500);
        }
        await logActivity({
          actor: s,
          action: 'team.cover.request',
          summary: 'Requested temporary captain cover',
          entityType: 'team',
          entityId: body.team,
          metadata: { until: body.until, proposedLead: body.proposedLead },
          request,
        });
        return reply({ ok: true });
      }

      if (body.action === 'cover_decision') {
        if (!supervisor) return reply({ message: 'Only supervisors can review cover requests.' }, 403);
        const { data: reqRow, error: fetchErr } = await db
          .from('ops_cover_requests')
          .select('id, team_id, requester_lead_id, proposed_lead_id, until_at, status')
          .eq('id', body.requestId)
          .maybeSingle();
        if (fetchErr) {
          if (isMissingRelation(fetchErr)) return reply({ message: 'Cover requests require migration 040.' }, 503);
          return reply({ message: 'Could not load cover request.' }, 500);
        }
        if (!reqRow || reqRow.status !== 'pending') {
          return reply({ message: 'This cover request is no longer pending.' }, 409);
        }
        const coverLead = body.coverLead || reqRow.proposed_lead_id;
        if (body.decision === 'approved') {
          if (!coverLead) return reply({ message: 'Choose a covering captain before approving.' }, 400);
          const { error: coverErr } = await db.rpc('lead_assign_cover', {
            p_actor: s.id,
            p_team: reqRow.team_id,
            p_from_lead: reqRow.requester_lead_id,
            p_cover_lead: coverLead,
            p_until: reqRow.until_at,
          });
          if (coverErr) {
            return reply({ message: 'Could not apply temporary cover. Verify the team, captains, and end time.' }, 409);
          }
        }
        const { error: updateErr } = await db
          .from('ops_cover_requests')
          .update({
            status: body.decision,
            proposed_lead_id: coverLead ?? reqRow.proposed_lead_id,
            decided_by: s.id,
            decided_at: new Date().toISOString(),
          })
          .eq('id', reqRow.id)
          .eq('status', 'pending');
        if (updateErr) return reply({ message: 'Could not update cover request.' }, 500);
        await logActivity({
          actor: s,
          action: 'team.cover.decision',
          summary: `${body.decision === 'approved' ? 'Approved' : 'Declined'} captain cover request`,
          entityType: 'team',
          entityId: reqRow.team_id,
          metadata: { requestId: reqRow.id, decision: body.decision, coverLead },
          request,
        });
        return reply({ ok: true });
      }
    }

    // Legacy attendance mark / submit payload
    const parsed = legacyInput.safeParse(rawBody);
    if (!parsed.success) return reply({}, 400);
    const { shift, person, status } = parsed.data;
    if (status === 'submit' ? !submit : !mark) return reply({}, 403);
    const { error } = await db.rpc('lead_attendance', {
      p_actor: s.id, p_shift: shift, p_person: person, p_status: status,
    });
    if (error) return reply({ message: 'Attendance could not be saved. Refresh and check your assignment and sheet status.' }, 409);
    await logActivity({
      actor: s,
      action: status === 'submit' ? 'attendance.submit' : 'attendance.mark',
      summary: status === 'submit' ? 'Submitted attendance' : 'Marked attendance as ' + status,
      entityType: 'shift',
      entityId: shift,
      metadata: { person },
      request,
    });
    return reply({ ok: true });
  }

  const { data, error } = await db.rpc('lead_roster', { p_actor: s.id });
  if (error) return reply({ message: 'Roster unavailable. Ask an administrator to check migration 037.' }, 503);
  const rawTeams = Array.isArray(data) ? data : [];
  const teamIds = rawTeams.map((t: { id?: string }) => t.id).filter((id): id is string => Boolean(id));

  let handovers: Array<Record<string, unknown>> = [];
  let coverRequests: Array<Record<string, unknown>> = [];

  if (teamIds.length) {
    try {
      const [hRes, cRes] = await Promise.all([
        db
          .from('ops_shift_handovers')
          .select('id, team_id, shift_id, category, note, created_at, admins(full_name, email)')
          .in('team_id', teamIds)
          .order('created_at', { ascending: false })
          .limit(60),
        db
          .from('ops_cover_requests')
          .select('id, team_id, requester_lead_id, proposed_lead_id, until_at, reason, status, created_at')
          .in('team_id', teamIds)
          .order('created_at', { ascending: false })
          .limit(40),
      ]);
      if (!hRes.error && hRes.data) {
        handovers = hRes.data.map((row) => {
          const author = Array.isArray(row.admins) ? row.admins[0] : row.admins;
          return {
            id: row.id,
            teamId: row.team_id,
            shiftId: row.shift_id,
            category: row.category,
            note: row.note,
            createdAt: row.created_at,
            authorName: author?.full_name || author?.email || 'Lead',
          };
        });
      }
      if (!cRes.error && cRes.data) {
        coverRequests = cRes.data.map((row) => ({
          id: row.id,
          teamId: row.team_id,
          requesterLeadId: row.requester_lead_id,
          proposedLeadId: row.proposed_lead_id,
          untilAt: row.until_at,
          reason: row.reason,
          status: row.status,
          createdAt: row.created_at,
        }));
      }
    } catch {
      // Optional tables from migration 040 — keep core roster available if not yet applied or mocked.
    }
  }

  // Supervisors see every active captain placed in their spaces, including captains who
  // have no volunteers assigned yet. Captains never receive this list.
  const captains: Record<string, { name: string; role: string; assigned: number }[]> = {};
  if (s.roleKey === 'supervisor' || s.roleKey === 'co_supervisor') {
    const ids = (rawTeams as { id: string }[]).map((t) => t.id);
    const leads = ids.length
      ? await db.from('ops_team_leads').select('team_id,role,admins!inner(full_name,role_key,status)')
          .in('team_id', ids).eq('admins.status', 'active').in('admins.role_key', ['zone_captain', 'co_zone_captain'])
      : { data: [], error: null };
    if (leads.error) return reply({ message: 'Captain list unavailable. Please retry.' }, 503);
    for (const team of rawTeams as { id: string; members: { captain: string | null }[] | null }[]) {
      captains[team.id] = (leads.data ?? [])
        .filter((l) => l.team_id === team.id)
        .map((l) => {
          const admin = (Array.isArray(l.admins) ? l.admins[0] : l.admins) as { full_name: string | null } | null;
          const name = admin?.full_name || 'Captain';
          return { name, role: l.role, assigned: (team.members ?? []).filter((m) => m.captain === name).length };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  const floor = hasFeature(s, 'floor');
  const alerts = hasFeature(s, 'alerts');
  // Practice never grants access to the desk simulator or the live tracking API.
  const practiceRole = floor && process.env.NODE_ENV === 'development' && process.env.TRACKING_MODE === 'sample'
    ? supervisor ? 'supervisor' : 'captain'
    : null;
  const live = process.env.TRACKING_MODE === 'live';
  const inbox = process.env.ALERT_CENTER === 'live' && process.env.TRACKING_MODE !== 'sample';
  const response = reply({
    captains,
    name: s.fullName,
    role: s.roleKey,
    adminId: s.id,
    mark,
    submit,
    attendance,
    teams: attendance ? rawTeams : rawTeams.map((team: object) => ({ ...team, shifts: [] })),
    handovers,
    coverRequests,
    alerts: alerts && inbox,
    courses: hasFeature(s, 'courses'),
    interviews: hasCapability(s, 'interviews.conduct'),
    practiceRole,
    live: floor && live,
    liveReason: !floor ? 'Ask your administrator for Live Floor access on your leadership account.'
      : !live && !practiceRole ? 'Live tracking is off on this server. Ask your administrator to enable live tracking for this event.' : null,
    alertReason: !alerts ? 'Ask your administrator for Alert Center access on your leadership account.'
      : !inbox ? 'Live alerts are off on this server. Use the event’s designated contact channel for assistance.' : null,
  });
  setAdminCookie(response, await signAdminJwt(s));
  return response;
}

export { handle as GET, handle as POST };
