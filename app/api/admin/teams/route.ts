import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import {
  applyRegistrationFilters,
  parseSector,
  parseSubsector,
  sanitizeSearch,
} from '@/app/lib/admin/registration-filters';
import { filterAndRankBySearch, personSearchFields } from '@/app/lib/admin/search';
import { teamPayload } from '@/app/lib/admin/team-payload';
import { isTeamScopedLead, supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const gate = await requireCapability(request, 'teams.view');
  if (!gate.ok) return gate.error;

  const cohortId = request.nextUrl.searchParams.get('cohortId') || '';
  const mode = request.nextUrl.searchParams.get('mode');
  const q = sanitizeSearch(request.nextUrl.searchParams.get('q') || '');
  const sector = parseSector(request.nextUrl.searchParams.get('sector'));
  const subsector = parseSubsector(request.nextUrl.searchParams.get('subsector'));

  try {
    const supabase = getSupabaseAdmin();

    if (mode === 'candidates') {
      // Sector/subsector in DB; spelling search ranked in memory so typos still hit.
      let peopleQuery = supabase
        .from('registrations')
        .select(
          'id, registration_id, first_name, middle_name, last_name, sector, health_subsectors, role_subsectors, email, phone, cohort, review_status',
        )
        .eq('review_status', 'approved')
        .order('first_name', { ascending: true })
        .limit(q || sector || subsector ? 2000 : 80);

      if (cohortId) {
        const { data: cohort } = await supabase.from('ops_cohorts').select('code').eq('id', cohortId).maybeSingle();
        if (cohort?.code) peopleQuery = peopleQuery.eq('cohort', cohort.code);
      }

      peopleQuery = applyRegistrationFilters(peopleQuery as never, {
        sector,
        subsector,
      }, { includeStatus: false }) as typeof peopleQuery;

      const people = await peopleQuery;
      if (people.error) return dbError(people.error);

      const pool = people.data ?? [];
      const ranked = q
        ? filterAndRankBySearch(pool, q, (person) => [
            ...personSearchFields(person),
            ...(person.health_subsectors ?? []),
            ...(person.role_subsectors ?? []),
          ], { limit: 80 })
        : pool.slice(0, 80);

      const isSuperAdmin = gate.session.role === 'super_admin';
      const candidates = ranked.map((person) => {
        if (isSuperAdmin) return person;
        const { email: _email, phone: _phone, ...safe } = person;
        void _email;
        void _phone;
        return safe;
      });
      return NextResponse.json({ candidates });
    }

    const scopedTeamIds = await supervisedTeamIds(supabase, gate.session);
    let teamsQuery = supabase
      .from('ops_teams')
      .select(
        'id, cohort_id, name, code, description, sector, subsector, supervisor_admin_id, co_supervisor_admin_id, status, is_lost_and_found, required_count, backup_count, created_at, ops_cohorts(name, code), ops_team_members(count), ops_team_leads(count)',
      )
      .order('created_at', { ascending: false });
    if (cohortId) teamsQuery = teamsQuery.eq('cohort_id', cohortId);
    if (scopedTeamIds) {
      if (!scopedTeamIds.length) {
        return NextResponse.json({ teams: [], cohorts: [], admins: [], scoped: true });
      }
      teamsQuery = teamsQuery.in('id', scopedTeamIds);
    }

    const [teams, cohorts, admins] = await Promise.all([
      teamsQuery,
      supabase.from('ops_cohorts').select('id, name, code').order('name'),
      supabase.from('admins').select('id, full_name, email, status, role_key').eq('status', 'active').order('full_name'),
    ]);
    if (teams.error) return dbError(teams.error);
    if (cohorts.error) return dbError(cohorts.error);

    const scoped = isTeamScopedLead(gate.session);

    return NextResponse.json({
      teams: (teams.data ?? []).map((team) => ({
        ...team,
        members: Array.isArray(team.ops_team_members) ? team.ops_team_members[0]?.count ?? 0 : 0,
        leads: Array.isArray(team.ops_team_leads) ? team.ops_team_leads[0]?.count ?? 0 : 0,
        ops_team_members: undefined,
        ops_team_leads: undefined,
      })),
      cohorts: scoped ? [] : cohorts.data ?? [],
      admins: (admins.data ?? []).filter((admin) => !scoped || admin.id === gate.session.id),
      scoped: Boolean(scopedTeamIds),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireCapability(request, 'teams.create');
  if (!gate.ok) return gate.error;
  const parsed = teamPayload(await request.json().catch(() => ({})));
  if ('error' in parsed) {
    return NextResponse.json({ error: 'DUAL_ROLE', message: parsed.error }, { status: 400 });
  }
  const payload = parsed;
  if (!payload.cohort_id || !payload.name) {
    return NextResponse.json({ error: 'INVALID', message: 'Name and cohort are required.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from('ops_teams').insert(payload).select('id').single();
    if (error) {
      if (error.code === '23505' && error.message.includes('idx_ops_teams_lost_found_cohort')) {
        return NextResponse.json(
          { error: 'LOST_FOUND_TEAM_EXISTS', message: 'This event already has an active Lost & Found team.' },
          { status: 409 },
        );
      }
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
      action: 'team.create',
      summary: `${gate.session.fullName} created operational space “${payload.name}”`,
      entityType: 'team',
      entityId: data.id,
      metadata: payload,
      request,
    });
    return NextResponse.json({ id: data.id });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
