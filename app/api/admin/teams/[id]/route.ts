import { readAll } from '@/app/lib/supabase/read-all';
type TeamMemberRow = {
  id?: string; role: string; assignment_role?: string | null; registration_id: string;
  registrations: Record<string, unknown> | Record<string, unknown>[] | null;
};
import { hasCapability } from '@/app/lib/admin/permissions';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { teamPayload } from '@/app/lib/admin/team-payload';
import { isTeamScopedLead, supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function assertNoDualSupervisor(
  supervisorAdminId: string | null,
  coSupervisorAdminId: string | null,
) {
  if (supervisorAdminId && coSupervisorAdminId && supervisorAdminId === coSupervisorAdminId) {
    return 'The same account cannot be both supervisor and co-supervisor on one space.';
  }
  return null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.view');
  if (!gate.ok) return gate.error;
  const { id } = await params;

  try {
    const supabase = getSupabaseAdmin();
    const { data: team, error } = await supabase
      .from('ops_teams')
      .select(
        'id, cohort_id, name, code, description, sector, subsector, supervisor_admin_id, co_supervisor_admin_id, status, is_lost_and_found, required_count, backup_count, created_at, ops_cohorts(id, name, code)',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) return dbError(error);
    if (!team) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const scopedTeamIds = await supervisedTeamIds(supabase, gate.session);
    if (scopedTeamIds && !scopedTeamIds.includes(id)) {
      return NextResponse.json(
        { error: 'FORBIDDEN', message: 'You can only open operational spaces you are assigned to.' },
        { status: 403 },
      );
    }

    const [members, leads, admins, shifts] = await Promise.all([
      // Page by page: a team can have more than the API's 1,000 rows per request.
      readAll<TeamMemberRow>((from, to) =>
        supabase
          .from('ops_team_members')
          .select(
            'id, role, assignment_role, registration_id, registrations(id, registration_id, first_name, middle_name, last_name, sector, health_subsectors, role_subsectors, email, phone, review_status)',
          )
          .eq('team_id', id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)),
      supabase
        .from('ops_team_leads')
        .select('id, role, admin_id, admins(id, full_name, email, role_key, status)')
        .eq('team_id', id)
        .order('created_at', { ascending: true }),
      supabase.from('admins').select('id, full_name, email, status, role_key').eq('status', 'active').order('full_name'),
      supabase
        .from('ops_shifts')
        .select('id, name, shift_date, start_time, end_time, kind, sheet_status, capacity')
        .eq('team_id', id)
        .order('shift_date', { ascending: true }),
    ]);
    if (members.error) return dbError(members.error as never);
    if (leads.error) return dbError(leads.error);

    const isScoped = isTeamScopedLead(gate.session);
    const isSuperAdmin = gate.session.role === 'super_admin';

    let allowedRegistrationIds: Set<string> | null = null;
    if (isScoped) {
      const { data: scopedRows, error: scopedError } = await readAll<{ registration_id: string }>((from, to) => supabase
        .from('leadership_scope')
        .select('registration_id')
        .eq('admin_id', gate.session.id)
        .eq('team_id', id).order('registration_id').range(from, to));
      if (scopedError) return dbError(scopedError as never);
      allowedRegistrationIds = new Set((scopedRows ?? []).map((row) => row.registration_id));
    }

    return NextResponse.json({
      team,
      members: (members.data ?? [])
        .filter((row) => !allowedRegistrationIds || allowedRegistrationIds.has(row.registration_id))
        .map((row) => {
        const person = Array.isArray(row.registrations) ? row.registrations[0] : row.registrations;
        const assignmentRole = (row as { assignment_role?: string }).assignment_role || 'primary';
        if (!person) {
          return {
            id: row.id,
            role: row.role,
            assignmentRole,
            registrationId: row.registration_id,
            person: null,
          };
        }
        if (isSuperAdmin) {
          return {
            id: row.id,
            role: row.role,
            assignmentRole,
            registrationId: row.registration_id,
            person,
          };
        }
        // Leads see roster identity for attendance; credentials stay superadmin-only.
        const { email: _email, phone: _phone, ...safe } = person as typeof person & {
          email?: string;
          phone?: string;
        };
        void _email;
        void _phone;
        return {
          id: row.id,
          role: row.role,
          assignmentRole,
          registrationId: row.registration_id,
          person: isScoped ? safe : person,
        };
      }),
      leads: (leads.data ?? []).map((row) => {
        const admin = Array.isArray(row.admins) ? row.admins[0] : row.admins;
        return {
          id: row.id,
          role: row.role,
          adminId: row.admin_id,
          admin,
        };
      }),
      admins: isScoped
        ? (admins.data ?? []).filter((admin) => admin.id === gate.session.id)
        : admins.data ?? [],
      shifts: shifts.data ?? [],
      canAssign: hasCapability(gate.session, 'teams.edit'),
      readOnly: isScoped,
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const parsed = teamPayload(body);
  if ('error' in parsed) {
    return NextResponse.json({ error: 'DUAL_ROLE', message: parsed.error }, { status: 400 });
  }
  const payload = parsed;
  const dual = assertNoDualSupervisor(payload.supervisor_admin_id, payload.co_supervisor_admin_id);
  if (dual) {
    return NextResponse.json({ error: 'DUAL_ROLE', message: dual }, { status: 400 });
  }
  if (!payload.cohort_id || !payload.name) {
    return NextResponse.json({ error: 'INVALID', message: 'Name and cohort are required.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data: existingTeam, error: existingTeamError } = await supabase
      .from('ops_teams')
      .select('cohort_id')
      .eq('id', id)
      .maybeSingle();
    if (existingTeamError) return dbError(existingTeamError);
    if (!existingTeam) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const [allReports, unresolvedReports] = await Promise.all([
      supabase
        .from('ops_lost_found_reports')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', id),
      supabase
        .from('ops_lost_found_reports')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', id)
        .in('status', ['open', 'under_review', 'matched']),
    ]);
    if (allReports.error) return dbError(allReports.error);
    if (unresolvedReports.error) return dbError(unresolvedReports.error);
    if (allReports.count && existingTeam.cohort_id !== payload.cohort_id) {
      return NextResponse.json(
        { error: 'LOST_FOUND_REPORTS_EXIST', message: 'A team with Lost & Found reports cannot be moved to another event.' },
        { status: 409 },
      );
    }
    if (
      unresolvedReports.count &&
      (!payload.is_lost_and_found || payload.status !== 'active')
    ) {
      return NextResponse.json(
        {
          error: 'LOST_FOUND_REPORTS_UNRESOLVED',
          message: 'Resolve all open Lost & Found reports before disabling or archiving this team.',
        },
        { status: 409 },
      );
    }

    const leadAdminIds = [payload.supervisor_admin_id, payload.co_supervisor_admin_id].filter(Boolean) as string[];
    if (leadAdminIds.length) {
      const { data: existingLeads, error: leadError } = await supabase
        .from('ops_team_leads')
        .select('admin_id, role')
        .eq('team_id', id)
        .in('admin_id', leadAdminIds);
      if (leadError) return dbError(leadError);
      if ((existingLeads ?? []).length) {
        return NextResponse.json(
          {
            error: 'DUAL_ROLE',
            message: 'That account is already a zone captain on this space. No dual roles.',
          },
          { status: 400 },
        );
      }
    }

    const { error } = await supabase.from('ops_teams').update(payload).eq('id', id);
    if (error?.code === '23505' && error.message.includes('idx_ops_teams_lost_found_cohort')) {
      return NextResponse.json(
        { error: 'LOST_FOUND_TEAM_EXISTS', message: 'This event already has an active Lost & Found team.' },
        { status: 409 },
      );
    }
    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'DUPLICATE', message: 'That space name already exists on this event.' },
          { status: 400 },
        );
      }
      return dbError(error);
    }
    await logActivity({
      actor: gate.session,
      action: 'team.update',
      summary: `${gate.session.fullName} updated operational space “${payload.name}”`,
      entityType: 'team',
      entityId: id,
      metadata: payload,
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.delete');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('ops_teams').delete().eq('id', id);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'team.delete',
      summary: `${gate.session.fullName} deleted an operational space`,
      entityType: 'team',
      entityId: id,
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
