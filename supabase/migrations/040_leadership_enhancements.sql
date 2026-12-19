begin;

-- Shift handover notes for supervisors and zone captains.
create table if not exists public.ops_shift_handovers (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.ops_shifts(id) on delete cascade,
  team_id uuid not null references public.ops_teams(id) on delete cascade,
  author_admin_id uuid not null references public.admins(id) on delete cascade,
  category text not null default 'general' check (category in ('general', 'issue', 'vip', 'supplies', 'staffing')),
  note text not null check (char_length(note) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists idx_ops_shift_handovers_shift on public.ops_shift_handovers(team_id, shift_id, created_at desc);
alter table public.ops_shift_handovers enable row level security;
revoke all on public.ops_shift_handovers from public, anon, authenticated;
grant select, insert on public.ops_shift_handovers to service_role;

-- Self-service temporary cover requests from zone captains for supervisor approval.
create table if not exists public.ops_cover_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.ops_teams(id) on delete cascade,
  requester_lead_id uuid not null references public.ops_team_leads(id) on delete cascade,
  proposed_lead_id uuid references public.ops_team_leads(id) on delete set null,
  until_at timestamptz not null,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by uuid references public.admins(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_ops_cover_requests_team on public.ops_cover_requests(team_id, status, created_at desc);
alter table public.ops_cover_requests enable row level security;
revoke all on public.ops_cover_requests from public, anon, authenticated;
grant select, insert, update on public.ops_cover_requests to service_role;

-- QR / ID badge scan scoped strictly to public.leadership_scope.
create or replace function public.lead_scan_attendance(
  p_actor uuid,
  p_shift uuid,
  p_code text,
  p_late_grace_minutes int default 15
)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  s ops_shifts%rowtype;
  r registrations%rowtype;
  v_status text;
  v_existing text;
  v_start timestamptz;
  v_now timestamptz := now();
  v_grace int := greatest(0, least(coalesce(p_late_grace_minutes, 15), 240));
begin
  select * into s from ops_shifts where id = p_shift and kind = 'ops' and sheet_status = 'open' for update;
  if not found then
    raise exception 'Sheet unavailable';
  end if;

  select * into r from registrations where upper(registration_id) = upper(trim(p_code)) limit 1;
  if not found then
    raise exception 'Volunteer not found';
  end if;
  if r.review_status <> 'approved' then
    raise exception 'Volunteer not approved';
  end if;

  perform 1 from ops_team_members where team_id = s.team_id and registration_id = r.id for share;
  if not exists (
    select from leadership_scope
    where admin_id = p_actor and team_id = s.team_id and cohort_id = s.cohort_id and registration_id = r.id
  ) then
    raise exception 'Not assigned';
  end if;

  select status into v_existing from ops_attendance where shift_id = s.id and registration_id = r.id;

  v_start := ((s.shift_date::text || ' ' || left(s.start_time::text, 8))::timestamp at time zone 'Africa/Addis_Ababa');
  v_status := case when v_now > (v_start + make_interval(mins => v_grace)) then 'late' else 'present' end;

  insert into ops_attendance(shift_id, registration_id, status, marked_by, checked_in_at)
  values (s.id, r.id, v_status, p_actor, v_now)
  on conflict (shift_id, registration_id) do update
    set status = excluded.status,
        marked_by = p_actor,
        checked_in_at = coalesce(ops_attendance.checked_in_at, excluded.checked_in_at),
        updated_at = v_now;

  return jsonb_build_object(
    'id', r.id,
    'code', r.registration_id,
    'name', concat_ws(' ', r.first_name, r.middle_name, r.last_name),
    'status', v_status,
    'alreadyMarked', v_existing is not null
  );
end $$;

-- Allow a supervisor of an active team to set temporary cover for a captain's assigned volunteers.
create or replace function public.lead_assign_cover(
  p_actor uuid,
  p_team uuid,
  p_from_lead uuid,
  p_cover_lead uuid,
  p_until timestamptz
)
returns int language plpgsql set search_path = public, pg_temp as $$
declare
  n int;
begin
  if p_until is null or p_until <= now() or not isfinite(p_until) or p_from_lead = p_cover_lead then
    raise exception 'Invalid cover request';
  end if;

  if not exists (
    select from ops_teams t
    join ops_cohorts c on c.id = t.cohort_id
    join admins a on a.id = p_actor
    where t.id = p_team
      and t.status = 'active'
      and c.status <> 'closed'
      and (c.ends_on is null or c.ends_on >= (now() at time zone 'Africa/Addis_Ababa')::date)
      and a.status = 'active'
      and a.role_key in ('supervisor', 'co_supervisor')
      and a.id in (t.supervisor_admin_id, t.co_supervisor_admin_id)
  ) then
    raise exception 'Not authorized';
  end if;

  perform 1 from ops_team_leads l join admins a on a.id = l.admin_id
    where l.id = p_cover_lead and l.team_id = p_team and a.status = 'active'
      and a.role_key in ('zone_captain', 'co_zone_captain') for share;
  if not found then
    raise exception 'Invalid cover lead';
  end if;

  perform set_config('cphia.assignment_actor', p_actor::text, true);
  update ops_team_members
    set cover_lead_id = p_cover_lead,
        cover_until = p_until
    where team_id = p_team
      and captain_lead_id = p_from_lead
      and captain_lead_id is distinct from p_cover_lead;
  get diagnostics n = row_count;
  return n;
end $$;

-- Enhanced lead_roster snapshot: preserves all existing keys while adding audit meta,
-- captain breakdown, cover expiry, and field-lead contacts (no volunteer PII).
create or replace function public.lead_roster(p_actor uuid) returns jsonb language sql stable
set search_path = public, pg_temp as $$
with scope as (select * from leadership_scope where admin_id = p_actor),
teams as (select distinct team_id, team_name, cohort_id from scope)
select coalesce(jsonb_agg(jsonb_build_object(
  'id', t.team_id,
  'name', t.team_name,
  'event', c.code,
  'members', (
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'code', r.registration_id,
      'name', concat_ws(' ', r.first_name, r.middle_name, r.last_name),
      'sector', r.sector,
      'captain', x.captain_name,
      'captainLeadId', m.captain_lead_id,
      'coverLeadId', case when m.cover_lead_id is not null and m.cover_until > now() then m.cover_lead_id end,
      'coverUntil', case when m.cover_lead_id is not null and m.cover_until > now() then m.cover_until end
    ) order by r.first_name, r.id)
    from scope x
    join registrations r on r.id = x.registration_id
    join ops_team_members m on m.team_id = t.team_id and m.registration_id = r.id
    where x.team_id = t.team_id
  ),
  'captains', coalesce((
    select jsonb_agg(jsonb_build_object(
      'leadId', l.id,
      'adminId', a.id,
      'name', coalesce(a.full_name, a.email),
      'email', a.email,
      'role', l.role,
      'assignedCount', (
        select count(*) from ops_team_members m2
        where m2.team_id = t.team_id
          and case when m2.cover_lead_id is not null and m2.cover_until > now() then m2.cover_lead_id else m2.captain_lead_id end = l.id
      )
    ) order by a.full_name, l.id)
    from ops_team_leads l
    join admins a on a.id = l.admin_id and a.status = 'active'
    where l.team_id = t.team_id and a.role_key in ('zone_captain', 'co_zone_captain')
  ), '[]'::jsonb),
  'contacts', coalesce((
    select jsonb_agg(jsonb_build_object(
      'adminId', a.id,
      'name', coalesce(a.full_name, a.email),
      'email', a.email,
      'role', c_role.role_label
    ) order by c_role.sort_order, a.full_name)
    from (
      select ot.supervisor_admin_id as admin_id, 'Supervisor' as role_label, 1 as sort_order
      from ops_teams ot where ot.id = t.team_id and ot.supervisor_admin_id is not null
      union
      select ot.co_supervisor_admin_id, 'Co-supervisor', 2
      from ops_teams ot where ot.id = t.team_id and ot.co_supervisor_admin_id is not null
      union
      select l.admin_id, case when l.role = 'co_zone_captain' then 'Co-zone captain' else 'Zone captain' end, 3
      from ops_team_leads l where l.team_id = t.team_id
    ) c_role
    join admins a on a.id = c_role.admin_id and a.status = 'active'
  ), '[]'::jsonb),
  'shifts', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'date', s.shift_date,
      'start', s.start_time,
      'end', s.end_time,
      'location', s.location,
      'status', s.sheet_status,
      'marks', coalesce((
        select jsonb_object_agg(a.registration_id, a.status)
        from ops_attendance a
        join scope x on x.registration_id = a.registration_id and x.team_id = t.team_id
        where a.shift_id = s.id
      ), '{}'::jsonb),
      'markMeta', coalesce((
        select jsonb_object_agg(a.registration_id, jsonb_build_object(
          'status', a.status,
          'markedBy', coalesce(ma.full_name, ma.email, 'System'),
          'updatedAt', coalesce(a.updated_at, a.checked_in_at)
        ))
        from ops_attendance a
        join scope x on x.registration_id = a.registration_id and x.team_id = t.team_id
        left join admins ma on ma.id = a.marked_by
        where a.shift_id = s.id
      ), '{}'::jsonb)
    ) order by s.shift_date desc, s.start_time desc)
    from ops_shifts s
    where s.team_id = t.team_id and s.cohort_id = t.cohort_id and s.kind = 'ops'
  ), '[]'::jsonb)
) order by t.team_name, t.team_id), '[]'::jsonb)
from teams t
join ops_cohorts c on c.id = t.cohort_id
$$;

revoke all on function
  public.lead_scan_attendance(uuid, uuid, text, int),
  public.lead_assign_cover(uuid, uuid, uuid, uuid, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.lead_scan_attendance(uuid, uuid, text, int),
  public.lead_assign_cover(uuid, uuid, uuid, uuid, timestamptz)
to service_role;

commit;
