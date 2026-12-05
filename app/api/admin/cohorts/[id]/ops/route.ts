import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'cohorts.view');
  if (!gate.ok) return gate.error;
  if (!hasCapability(gate.session, 'teams.view') && gate.session.role !== 'super_admin') {
    // Still allow cohort leads who can see cohorts; spaces list may be empty without teams.view.
  }
  const { id } = await params;

  try {
    const supabase = getSupabaseAdmin();
    const { data: cohort, error } = await supabase
      .from('ops_cohorts')
      .select('id, name, code, venue, status, starts_on, ends_on, capacity')
      .eq('id', id)
      .maybeSingle();
    if (error) return dbError(error);
    if (!cohort) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const scopedTeamIds = await supervisedTeamIds(supabase, gate.session);
    let teamsQuery = supabase
      .from('ops_teams')
      .select(
        'id, name, code, sector, subsector, status, supervisor_admin_id, co_supervisor_admin_id, ops_team_members(count), ops_team_leads(id, role, admin_id, admins(full_name, email, role_key))',
      )
      .eq('cohort_id', id)
      .eq('status', 'active')
      .order('name');
    if (scopedTeamIds) {
      if (!scopedTeamIds.length) {
        return NextResponse.json({
          cohort,
          spaces: [],
          totals: { spaces: 0, volunteers: 0, openSheets: 0, submittedSheets: 0, verifiedSheets: 0 },
          scoped: true,
        });
      }
      teamsQuery = teamsQuery.in('id', scopedTeamIds);
    }

    const [teamsResult, shiftsResult, volunteerCount] = await Promise.all([
      teamsQuery,
      supabase
        .from('ops_shifts')
        .select('id, name, shift_date, start_time, end_time, kind, sheet_status, team_id, is_floor_default')
        .eq('cohort_id', id)
        .order('shift_date', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('registrations')
        .select('id', { count: 'exact', head: true })
        .eq('cohort', cohort.code)
        .eq('review_status', 'approved'),
    ]);
    if (teamsResult.error) return dbError(teamsResult.error);
    if (shiftsResult.error) return dbError(shiftsResult.error);

    const adminIds = new Set<string>();
    for (const team of teamsResult.data ?? []) {
      if (team.supervisor_admin_id) adminIds.add(team.supervisor_admin_id);
      if (team.co_supervisor_admin_id) adminIds.add(team.co_supervisor_admin_id);
    }
    const { data: admins } = adminIds.size
      ? await supabase.from('admins').select('id, full_name, email').in('id', [...adminIds])
      : { data: [] as Array<{ id: string; full_name: string | null; email: string }> };
    const adminById = new Map((admins ?? []).map((row) => [row.id, row]));

    const shiftsByTeam = new Map<string, typeof shiftsResult.data>();
    let openSheets = 0;
    let submittedSheets = 0;
    let verifiedSheets = 0;
    for (const shift of shiftsResult.data ?? []) {
      if (shift.kind === 'ops' && shift.team_id) {
        const list = shiftsByTeam.get(shift.team_id) ?? [];
        list.push(shift);
        shiftsByTeam.set(shift.team_id, list);
      }
      const status = shift.sheet_status || 'open';
      if (status === 'open') openSheets += 1;
      else if (status === 'submitted') submittedSheets += 1;
      else if (status === 'verified') verifiedSheets += 1;
    }

    const spaces = (teamsResult.data ?? []).map((team) => {
      const memberCount = Array.isArray(team.ops_team_members)
        ? team.ops_team_members[0]?.count ?? 0
        : 0;
      const leads = (team.ops_team_leads ?? []).map((lead) => {
        const admin = one(lead.admins as { full_name: string | null; email: string; role_key?: string | null } | { full_name: string | null; email: string; role_key?: string | null }[] | null);
        return {
          id: lead.id,
          role: lead.role,
          name: admin?.full_name || admin?.email || 'Lead',
        };
      });
      const teamShifts = shiftsByTeam.get(team.id) ?? [];
      const sheetCounts = { open: 0, submitted: 0, verified: 0 };
      for (const shift of teamShifts) {
        const status = (shift.sheet_status || 'open') as keyof typeof sheetCounts;
        if (status in sheetCounts) sheetCounts[status] += 1;
      }
      return {
        id: team.id,
        name: team.name,
        code: team.code,
        sector: team.sector || '',
        subsector: team.subsector || '',
        status: team.status,
        members: memberCount,
        supervisor: team.supervisor_admin_id
          ? (adminById.get(team.supervisor_admin_id)?.full_name
            || adminById.get(team.supervisor_admin_id)?.email
            || null)
          : null,
        coSupervisor: team.co_supervisor_admin_id
          ? (adminById.get(team.co_supervisor_admin_id)?.full_name
            || adminById.get(team.co_supervisor_admin_id)?.email
            || null)
          : null,
        leads,
        sheetCounts,
        shifts: teamShifts.map((shift) => ({
          id: shift.id,
          name: shift.name,
          shift_date: shift.shift_date,
          start_time: shift.start_time,
          end_time: shift.end_time,
          sheet_status: shift.sheet_status,
          is_floor_default: shift.is_floor_default,
        })),
      };
    });

    const assignedVolunteers = spaces.reduce((sum, space) => sum + space.members, 0);

    return NextResponse.json({
      cohort,
      spaces,
      totals: {
        spaces: spaces.length,
        volunteers: volunteerCount.count ?? 0,
        assignedVolunteers,
        openSheets,
        submittedSheets,
        verifiedSheets,
      },
      scoped: Boolean(scopedTeamIds),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
