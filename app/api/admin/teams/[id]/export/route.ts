import { readAll } from '@/app/lib/supabase/read-all';
type TeamMemberRow = {
  captain_lead_id: string | null; cover_lead_id: string | null; cover_until: string | null;
  id?: string; role: string; assignment_role?: string | null; registration_id: string;
  registrations: Record<string, unknown> | Record<string, unknown>[] | null;
};
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { formatVolunteerName } from '@/app/lib/admin/types';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.view');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  const isSuperAdmin = gate.session.role === 'super_admin';

  try {
    const supabase = getSupabaseAdmin();
    const scopedTeamIds = await supervisedTeamIds(supabase, gate.session);
    if (scopedTeamIds && !scopedTeamIds.includes(id)) {
      return NextResponse.json(
        { error: 'FORBIDDEN', message: 'You can only export spaces you are assigned to.' },
        { status: 403 },
      );
    }

    const { data: team, error } = await supabase
      .from('ops_teams')
      .select(
        'id, name, code, description, sector, subsector, status, supervisor_admin_id, co_supervisor_admin_id, ops_cohorts(id, name, code)',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) return dbError(error);
    if (!team) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const adminIds = [team.supervisor_admin_id, team.co_supervisor_admin_id].filter(Boolean) as string[];
    const [members, leads, admins, shifts] = await Promise.all([
      // Page by page: an export must never stop at the API's 1,000 rows per request.
      readAll<TeamMemberRow>((from, to) =>
        supabase
          .from('ops_team_members')
          .select(
            'registration_id, role, captain_lead_id, cover_lead_id, cover_until, registrations(registration_id, first_name, middle_name, last_name, sector, health_subsectors, role_subsectors, email, phone, review_status)',
          )
          .eq('team_id', id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)),
      supabase
        .from('ops_team_leads')
        .select('id, role, admins(full_name, email, role_key)')
        .eq('team_id', id)
        .order('created_at', { ascending: true }),
      adminIds.length
        ? supabase.from('admins').select('id, full_name, email').in('id', adminIds)
        : Promise.resolve({ data: [] as Array<{ id: string; full_name: string | null; email: string }>, error: null }),
      supabase
        .from('ops_shifts')
        .select('name, shift_date, start_time, end_time, kind, sheet_status, location, capacity')
        .eq('team_id', id)
        .order('shift_date', { ascending: true }),
    ]);
    if (members.error) return dbError(members.error as never);
    if (leads.error) return dbError(leads.error);
    if (admins.error) return dbError(admins.error);
    if (shifts.error) return dbError(shifts.error);

    const adminById = new Map((admins.data ?? []).map((row) => [row.id, row]));
    const leadNameById = new Map(
      (leads.data ?? []).map((lead) => {
        const admin = one(lead.admins as { full_name: string | null; email: string } | { full_name: string | null; email: string }[] | null);
        return [lead.id, admin?.full_name || admin?.email || 'Captain'];
      }),
    );
    const nowMs = Date.now();
    if (scopedTeamIds) {
      const scope = await readAll<{ registration_id: string }>((from, to) =>
        supabase.from('leadership_scope').select('registration_id')
          .eq('admin_id', gate.session.id).eq('team_id', id)
          .order('registration_id').range(from, to));
      if (scope.error) return dbError(scope.error as never);
      const allowed = new Set(scope.data.map(row => row.registration_id));
      members.data = members.data.filter(row => allowed.has(row.registration_id));
    }
    const unassignedCount = (members.data ?? []).filter((member) => !member.captain_lead_id && !(member.cover_lead_id && member.cover_until && Date.parse(member.cover_until) > nowMs)).length;
    const cohort = one(team.ops_cohorts as { name: string; code: string } | { name: string; code: string }[] | null);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Ethiopia Volunteers Desk';
    workbook.created = new Date();

    const summary = workbook.addWorksheet('Space');
    summary.addRows([
      ['Operational space', team.name],
      ['Code', team.code || ''],
      ['Event', cohort ? `${cohort.code} · ${cohort.name}` : ''],
      ['Sector', team.sector || ''],
      ['Subsector', team.subsector || ''],
      ['Status', team.status],
      ['Description', team.description || ''],
      [
        'Supervisor',
        team.supervisor_admin_id
          ? (adminById.get(team.supervisor_admin_id)?.full_name
            || adminById.get(team.supervisor_admin_id)?.email
            || team.supervisor_admin_id)
          : '',
      ],
      [
        'Co-supervisor',
        team.co_supervisor_admin_id
          ? (adminById.get(team.co_supervisor_admin_id)?.full_name
            || adminById.get(team.co_supervisor_admin_id)?.email
            || team.co_supervisor_admin_id)
          : '',
      ],
      ['Volunteers', String((members.data ?? []).length)],
      ['Unassigned (no captain)', String(unassignedCount)],
      ['Zone leads', String((leads.data ?? []).length)],
      ['Ops shifts', String((shifts.data ?? []).length)],
    ]);
    summary.getColumn(1).width = 18;
    summary.getColumn(2).width = 48;

    const leadsSheet = workbook.addWorksheet('Zone leads');
    leadsSheet.addRow(['Role', 'Name', 'Email', 'Desk role']);
    for (const lead of leads.data ?? []) {
      const admin = one(lead.admins as { full_name: string | null; email: string; role_key?: string | null } | { full_name: string | null; email: string; role_key?: string | null }[] | null);
      leadsSheet.addRow([
        lead.role,
        admin?.full_name || '',
        isSuperAdmin ? (admin?.email || '') : '',
        admin?.role_key || '',
      ]);
    }
    leadsSheet.getRow(1).font = { bold: true };
    leadsSheet.columns = [{ width: 18 }, { width: 28 }, { width: 32 }, { width: 18 }];

    const roster = workbook.addWorksheet('Volunteers');
    const rosterHeaders = isSuperAdmin
      ? ['Zone captain', 'Cover until', 'Registration ID', 'Name', 'Sector', 'Health subsectors', 'Role subsectors', 'Email', 'Phone', 'Status']
      : ['Zone captain', 'Cover until', 'Registration ID', 'Name', 'Sector', 'Health subsectors', 'Role subsectors', 'Status'];
    roster.addRow(rosterHeaders);
    const sortedMembers = [...(members.data ?? [])].sort((a, b) => {
      const aName = a.captain_lead_id ? (leadNameById.get(a.captain_lead_id) || 'ZZZ') : 'ZZZ Unassigned';
      const bName = b.captain_lead_id ? (leadNameById.get(b.captain_lead_id) || 'ZZZ') : 'ZZZ Unassigned';
      return aName.localeCompare(bName);
    });
    for (const member of sortedMembers) {
      const person = one(member.registrations as unknown as {
        registration_id: string;
        first_name: string;
        middle_name?: string | null;
        last_name: string;
        sector: string;
        health_subsectors?: string[] | null;
        role_subsectors?: string[] | null;
        email?: string | null;
        phone?: string | null;
        review_status?: string | null;
      } | Array<{
        registration_id: string;
        first_name: string;
        middle_name?: string | null;
        last_name: string;
        sector: string;
        health_subsectors?: string[] | null;
        role_subsectors?: string[] | null;
        email?: string | null;
        phone?: string | null;
        review_status?: string | null;
      }> | null);
      if (!person) continue;
      const activeCover = member.cover_lead_id && member.cover_until && Date.parse(member.cover_until) > nowMs;
      const captainLabel = activeCover
        ? `${leadNameById.get(member.cover_lead_id!) || 'Cover captain'} (cover)`
        : (member.captain_lead_id ? (leadNameById.get(member.captain_lead_id) || 'Former captain') : 'Unassigned');
      const coverUntilLabel = activeCover && member.cover_until ? member.cover_until : '';
      const base = [
        captainLabel,
        coverUntilLabel,
        person.registration_id,
        formatVolunteerName(person),
        person.sector || '',
        (person.health_subsectors ?? []).join(', '),
        (person.role_subsectors ?? []).join(', '),
      ];
      if (isSuperAdmin) {
        roster.addRow([...base, person.email || '', person.phone || '', person.review_status || '']);
      } else {
        roster.addRow([...base, person.review_status || '']);
      }
    }
    roster.getRow(1).font = { bold: true };
    roster.columns = rosterHeaders.map((header) => ({
      width: header === 'Name' ? 28 : header.includes('subsector') ? 24 : 16,
    }));

    const shiftsSheet = workbook.addWorksheet('Shifts');
    shiftsSheet.addRow(['Name', 'Date', 'Start', 'End', 'Kind', 'Sheet', 'Location', 'Capacity']);
    for (const shift of shifts.data ?? []) {
      shiftsSheet.addRow([
        shift.name,
        shift.shift_date,
        String(shift.start_time).slice(0, 5),
        String(shift.end_time).slice(0, 5),
        shift.kind,
        shift.sheet_status,
        shift.location || '',
        shift.capacity ?? '',
      ]);
    }
    shiftsSheet.getRow(1).font = { bold: true };
    shiftsSheet.columns = [
      { width: 28 },
      { width: 12 },
      { width: 10 },
      { width: 10 },
      { width: 12 },
      { width: 12 },
      { width: 20 },
      { width: 10 },
    ];

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const stamp = new Date().toISOString().slice(0, 10);
    const safeName = team.code || team.name.replace(/[^\w.-]+/g, '-').slice(0, 40) || 'space';
    const filename = `ops-space-${safeName}-${stamp}.xlsx`;

    await logActivity({
      actor: gate.session,
      action: 'team.export',
      summary: `${gate.session.fullName} exported operational space “${team.name}”`,
      entityType: 'team',
      entityId: id,
      request,
    });

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
