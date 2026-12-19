import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logActivity } from '@/app/lib/admin/activity';
import { hasCapability, hasFeature } from '@/app/lib/admin/permissions';
import { verifyAdminSession } from '@/app/lib/admin/session';
import { canLeadSubmitAttendance, isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const input = z.discriminatedUnion('status', [
  z.object({ shift: z.string().uuid(), person: z.string().uuid(), status: z.enum(['present','late','absent','excused']) }),
  z.object({ shift: z.string().uuid(), person: z.null(), status: z.literal('submit') }),
]);

async function handle(request: NextRequest) {
  const s = await verifyAdminSession(request, true);
  if (!s) return reply({ message: 'Please sign in again.' }, 401);
  if (!isTeamScopedLead(s) || !hasCapability(s, 'teams.view')) return reply({ message: 'Roster access required.' }, 403);
  const db = getSupabaseAdmin();
  const attendance = hasCapability(s, 'attendance.view');
  const mark = attendance && hasCapability(s, 'attendance.mark');
  const submit = attendance && canLeadSubmitAttendance(s) && hasCapability(s, 'attendance.submit');
  if (request.method === 'POST') {
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site' || !parsed.success) return reply({}, 400);
    const { shift, person, status } = parsed.data;
    if (status === 'submit' ? !submit : !mark) return reply({}, 403);
    const { error } = await db.rpc('lead_attendance', {
      p_actor: s.id, p_shift: shift, p_person: person, p_status: status,
    });
    if (error) return reply({ message: 'Attendance could not be saved. Refresh and check your assignment and sheet status.' }, 409);
    await logActivity({ actor: s, action: status === 'submit' ? 'attendance.submit' : 'attendance.mark',
      summary: status === 'submit' ? 'Submitted attendance' : 'Marked attendance as ' + status,
      entityType: 'shift', entityId: shift, metadata: { person }, request });
    return reply({ ok: true });
  }
  const { data, error } = await db.rpc('lead_roster', { p_actor: s.id });
  if (error) return reply({ message: 'Roster unavailable. Ask an administrator to check migration 037.' }, 503);
  // Supervisors see every active captain placed in their spaces, including captains who
  // have no volunteers assigned yet. Captains never receive this list.
  const captains: Record<string, { name: string; role: string; assigned: number }[]> = {};
  if (s.roleKey === 'supervisor' || s.roleKey === 'co_supervisor') {
    const ids = (data as { id: string }[]).map((t) => t.id);
    const leads = ids.length
      ? await db.from('ops_team_leads').select('team_id,role,admins!inner(full_name,role_key,status)')
          .in('team_id', ids).eq('admins.status', 'active').in('admins.role_key', ['zone_captain', 'co_zone_captain'])
      : { data: [], error: null };
    if (leads.error) return reply({ message: 'Captain list unavailable. Please retry.' }, 503);
    for (const team of data as { id: string; members: { captain: string | null }[] | null }[]) {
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
  const live = process.env.TRACKING_MODE === 'live';
  const inbox = process.env.ALERT_CENTER === 'live' && process.env.TRACKING_MODE !== 'sample';
  return reply({
    name: s.fullName, role: s.roleKey, mark, submit, attendance, captains,
    teams: attendance ? data : data.map((team: object) => ({ ...team, shifts: [] })),
    alerts: alerts && inbox, courses: hasFeature(s, 'courses'),
    live: floor && live,
    liveReason: !floor ? 'Ask your administrator for Live Floor access on your leadership account.'
      : !live ? 'Live tracking is off on this server. Ask your administrator to enable live tracking for this event.' : null,
    alertReason: !alerts ? 'Ask your administrator for Alert Center access on your leadership account.'
      : !inbox ? 'Live alerts are off on this server. Use the event’s designated contact channel for assistance.' : null,
  });
}
export { handle as GET, handle as POST };
