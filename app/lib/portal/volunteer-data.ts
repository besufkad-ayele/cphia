import type { SupabaseClient } from '@supabase/supabase-js';

export async function loadPortalProfile(supabase: SupabaseClient, registrationUuid: string) {
  const { data, error } = await supabase
    .from('registrations')
    .select(
      'id, registration_id, first_name, middle_name, last_name, email, phone, sector, health_subsectors, role_subsectors, profession, residence_region, residence_detail, review_status, cohort, location_request_at, photo_path',
    )
    .eq('id', registrationUuid)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function loadPortalFormProgress(supabase: SupabaseClient, registrationUuid: string, cohortCode: string | null) {
  let formsQuery = supabase
    .from('ops_forms')
    .select('id, title, status, required_for_portal, cohort_id, ops_cohorts(code)')
    .eq('required_for_portal', true)
    .in('status', ['published', 'closed']);

  const { data: forms, error: formsError } = await formsQuery;
  if (formsError) throw formsError;

  const relevant = (forms ?? []).filter((form) => {
    if (!cohortCode) return true;
    const cohort = Array.isArray(form.ops_cohorts) ? form.ops_cohorts[0] : form.ops_cohorts;
    if (!cohort?.code) return true;
    return cohort.code === cohortCode;
  }).slice(0, 3);

  const formIds = relevant.map((form) => form.id as string);
  let completedIds = new Set<string>();
  if (formIds.length) {
    const { data: responses, error: responsesError } = await supabase
      .from('ops_form_responses')
      .select('form_id')
      .eq('registration_id', registrationUuid)
      .in('form_id', formIds);
    if (responsesError) throw responsesError;
    completedIds = new Set((responses ?? []).map((row) => row.form_id as string));
  }

  const items = relevant.map((form) => ({
    id: form.id as string,
    title: form.title as string,
    required: true,
    completed: completedIds.has(form.id as string),
  }));

  const completedCount = items.filter((item) => item.completed).length;
  const unlocked = items.length === 0 ? true : completedCount >= Math.min(2, items.length);

  return { forms: items, completedCount, requiredCount: items.length, unlocked };
}

export async function loadPortalDeployment(supabase: SupabaseClient, registrationUuid: string) {
  const { data: memberships, error } = await supabase
    .from('ops_team_members')
    .select(
      'id, assignment_role, team_id, ops_teams(id, name, code, sector, subsector, cohort_id, status, ops_cohorts(code, name))',
    )
    .eq('registration_id', registrationUuid);
  if (error) throw error;

  const teams = (memberships ?? [])
    .map((row) => {
      const team = Array.isArray(row.ops_teams) ? row.ops_teams[0] : row.ops_teams;
      if (!team || team.status !== 'active') return null;
      const cohort = Array.isArray(team.ops_cohorts) ? team.ops_cohorts[0] : team.ops_cohorts;
      return {
        memberId: row.id as string,
        assignmentRole: (row.assignment_role as string) || 'primary',
        teamId: team.id as string,
        name: team.name as string,
        code: team.code as string,
        sector: team.sector as string,
        subsector: team.subsector as string,
        cohortCode: cohort?.code || null,
        cohortName: cohort?.name || null,
      };
    })
    .filter(Boolean);

  const teamIds = teams.map((team) => team!.teamId);
  let shifts: Array<Record<string, unknown>> = [];
  if (teamIds.length) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: shiftRows, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, name, shift_date, start_time, end_time, location, kind, team_id, sheet_status')
      .in('team_id', teamIds)
      .gte('shift_date', today)
      .order('shift_date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(40);
    if (shiftError) throw shiftError;
    shifts = shiftRows ?? [];
  }

  return { teams, shifts };
}
