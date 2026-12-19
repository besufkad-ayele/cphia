import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminSession } from '@/app/lib/admin/session';

/** Desk roles scoped to operational spaces they are assigned to. */
export const TEAM_SCOPED_ROLE_KEYS = new Set([
  'supervisor',
  'co_supervisor',
  'zone_captain',
  'co_zone_captain',
]);

/** Roles that may mark attendance on their assigned spaces. */
export const ATTENDANCE_MARK_ROLE_KEYS = new Set([
  'supervisor',
  'co_supervisor',
  'zone_captain',
  'co_zone_captain',
]);

/** Roles that may submit sheets for admin review. */
export const ATTENDANCE_SUBMIT_ROLE_KEYS = new Set([
  'supervisor',
  'co_supervisor',
]);

export type TeamLeadRole = 'zone_captain' | 'co_zone_captain';

export const TEAM_LEAD_ROLES = ['zone_captain', 'co_zone_captain'] as const;

export function isTeamLeadRole(value: string): value is TeamLeadRole {
  return (TEAM_LEAD_ROLES as readonly string[]).includes(value);
}

/** Floor leads are scoped to teams where they hold a leadership assignment. */
export function isTeamScopedLead(session: Pick<AdminSession, 'role' | 'roleKey'>) {
  if (session.role === 'super_admin') return false;
  return TEAM_SCOPED_ROLE_KEYS.has(session.roleKey || '');
}

/** @deprecated Use isTeamScopedLead — kept for older call sites. */
export function isTeamScopedSupervisor(session: Pick<AdminSession, 'role' | 'roleKey'>) {
  return isTeamScopedLead(session);
}

export function canLeadMarkAttendance(session: Pick<AdminSession, 'role' | 'roleKey'>) {
  if (session.role === 'super_admin') return true;
  if (!isTeamScopedLead(session)) return true; // non-scoped desk roles use capability checks only
  return ATTENDANCE_MARK_ROLE_KEYS.has(session.roleKey || '');
}

export function canLeadSubmitAttendance(session: Pick<AdminSession, 'role' | 'roleKey'>) {
  if (session.role === 'super_admin') return true;
  if (!isTeamScopedLead(session)) return true;
  return ATTENDANCE_SUBMIT_ROLE_KEYS.has(session.roleKey || '');
}

/**
 * Team ids this session may open for attendance / floor.
 * Returns null when the session is not team-scoped (full desk access via capabilities).
 */
export async function supervisedTeamIds(
  supabase: SupabaseClient,
  session: Pick<AdminSession, 'id' | 'role' | 'roleKey'>,
): Promise<string[] | null> {
  if (!isTeamScopedLead(session)) return null;

  const [asSupervisor, asCoSupervisor, asLead] = await Promise.all([
    supabase
      .from('ops_teams')
      .select('id')
      .eq('supervisor_admin_id', session.id)
      .eq('status', 'active'),
    supabase
      .from('ops_teams')
      .select('id')
      .eq('co_supervisor_admin_id', session.id)
      .eq('status', 'active'),
    supabase
      .from('ops_team_leads')
      .select('team_id')
      .eq('admin_id', session.id),
  ]);

  if (asSupervisor.error) throw asSupervisor.error;
  if (asCoSupervisor.error) throw asCoSupervisor.error;
  if (asLead.error) throw asLead.error;

  const ids = new Set<string>();
  for (const row of asSupervisor.data ?? []) ids.add(row.id);
  for (const row of asCoSupervisor.data ?? []) ids.add(row.id);

  const leadTeamIds = [...new Set((asLead.data ?? []).map((row) => row.team_id).filter(Boolean))];
  if (leadTeamIds.length) {
    const { data: activeLeadTeams, error: activeError } = await supabase
      .from('ops_teams')
      .select('id')
      .in('id', leadTeamIds)
      .eq('status', 'active');
    if (activeError) throw activeError;
    for (const row of activeLeadTeams ?? []) ids.add(row.id);
  }

  return [...ids];
}

export async function assertSupervisorOwnsShift(
  supabase: SupabaseClient,
  session: Pick<AdminSession, 'id' | 'role' | 'roleKey'>,
  shift: { kind?: string | null; team_id?: string | null },
) {
  const teamIds = await supervisedTeamIds(supabase, session);
  if (teamIds === null) return { ok: true as const };
  if (shift.kind !== 'ops' || !shift.team_id || !teamIds.includes(shift.team_id)) {
    return {
      ok: false as const,
      message: 'You can only open attendance for ops shifts on your assigned operational spaces.',
    };
  }
  return { ok: true as const };
}

/** Roles that exist for labeling / docs and must not be assigned as desk logins. */
export const NON_LOGIN_ROLE_KEYS = new Set<string>([]);

export function isAssignableDeskRole(role: { key: string; permissions?: unknown }) {
  if (NON_LOGIN_ROLE_KEYS.has(role.key)) return false;
  if (role.key === 'super_admin') return true;
  const permissions = Array.isArray(role.permissions) ? role.permissions : [];
  return permissions.length > 0;
}

// A placement must never silently turn a captain into a broad desk operator.
// Keep super admins available to repair older mismatched placements.
export async function captainRoleConflict(
  db: SupabaseClient,
  account: { id: string; role: string; roleKey: string },
) {
  if (account.role === 'super_admin' || isTeamLeadRole(account.roleKey)) return false;
  const { data, error } = await db.from('ops_team_leads')
    .select('team_id,ops_teams!inner(status)')
    .eq('admin_id', account.id).eq('ops_teams.status', 'active').limit(1);
  if (error || !data) throw new Error('Could not verify captain assignments');
  return data.length > 0;
}
