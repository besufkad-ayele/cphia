import type { NextRequest } from 'next/server';
import { verifyPortalSession } from '../portal/session';
import { verifyAdminJwt, ADMIN_SESSION_COOKIE } from '../admin/session';
import { cleanPermissions } from '../admin/permissions';
import { assignmentIndex, assignments } from '../admin/leadership';
import { captainRoleConflict, isTeamScopedLead } from '../admin/team-scope';
import { getSupabaseAdmin } from '../supabase/server';
import { sample } from './store';

export async function access(req: NextRequest, view: string) {
  if (view === 'portal') {
    const session = await verifyPortalSession(req);
    if (!session || sample) return null;
    return {
      person: 'v:' + session.registrationUuid,
      teams: [] as string[] | null,
      captain: false,
      request: false,
      manage: false,
      exportable: false,
    };
  }
  const session = await verifyAdminJwt(req.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (!session) return null;
  // The local simulator uses signed desk sessions and synthetic identities only.
  // Never look up or persist a real person in the sample database.
  if (sample) {
    if (isTeamScopedLead(session) || view !== 'desk' || !session.permissions.includes('floor')) return null;
    return {
      person: 'demo-operator',
      teams: null,
      captain: false,
      request: true,
      manage: true,
      exportable: true,
    };
  }
  if (!session.sessionId) return null;
  const db = getSupabaseAdmin();
  const [user, device] = await Promise.all([
    db
      .from('admins')
      .select('role,role_key,status,permissions,session_version')
      .eq('id', session.id)
      .single(),
    db
      .from('admin_device_sessions')
      .select('id')
      .eq('id', session.sessionId)
      .eq('admin_id', session.id)
      .is('revoked_at', null)
      .single(),
  ]);
  if (device.error || !device.data) return null;
  const legacy = user.error?.code === '42703' && user.error.message.includes('session_version');
  const resolved = legacy
    ? await db.from('admins').select('role,role_key,status,permissions').eq('id', session.id).single()
    : user;
  if (resolved.error || !resolved.data || resolved.data.status !== 'active') return null;
  if (legacy ? session.sessionVersion !== 0 : user.data?.session_version !== session.sessionVersion)
    return null;
  const a = resolved.data;
  if (a.role !== session.role || (a.role_key || a.role) !== session.roleKey) return null;
  if (await captainRoleConflict(db, session)) return null;
  const roster = isTeamScopedLead(session) ? await assignments(db, { admin_id: session.id }) : null;
  const teams = roster ? [...new Set(roster.map(r => r.team_id))] : null;
  const permissions = cleanPermissions(a.permissions) as string[];
  const permit = (key: string) =>
    a.role === 'super_admin' || (permissions.includes('floor') && permissions.includes('floor.' + key));
  const desk = view === 'desk';

  if (teams && !permissions.includes('floor')) return null;
  if (desk && !teams && !permit('locations')) return null;
  return {
    person: 'a:' + session.id,
    assigned: roster ? assignmentIndex(roster) : null,
    // Supervisors see which captain each volunteer reports to. Captains don't need it.
    captainOf:
      roster && !a.role_key.includes('captain')
        ? new Map(roster.filter((x) => x.captain_id).map((x) => [x.team_id + ':' + x.registration_id, x.captain_name || 'Captain']))
        : null,
    alerts: teams || (permit('locations') ? null : []),
    teams: !desk ? [] : teams,
    captain: !!teams && a.role_key.includes('captain'),
    request: desk && (!!teams || permit('request')),
    manage: desk && !teams && permit('zones'),
    exportable: desk && !teams && permit('locationExport'),
  };
}
