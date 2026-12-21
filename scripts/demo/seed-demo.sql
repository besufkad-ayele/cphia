-- CPHIA DEMO ACCOUNTS. Fictional people in their own demo event, so the team can try every role.
-- Safe to run more than once: it refreshes today's demo shift. Remove everything with remove-demo.sql.
--
-- How to run (Supabase SQL editor, as the super admin):
--   1. Replace PASTE-DEMO-PASSWORD below with the demo password from the sheet (10+ characters).
--   2. Run the whole script. The last result shows what was created.
--
-- WARNING: the demo admin is a real desk account. With its password, anyone can see real volunteers'
-- data, send team messages and start drills. It cannot manage staff accounts or roles.
-- Remove the demo (remove-demo.sql) before the event goes live.

begin;

do $$
declare
  pw constant text := 'PASTE-DEMO-PASSWORD';
  d_event constant uuid := '0000de00-0000-4000-8000-000000000001';
  d_team constant uuid := '0000de00-0000-4000-8000-000000000101';
  d_admin constant uuid := '0000de00-0000-4000-8000-000000000201';
  d_supervisor constant uuid := '0000de00-0000-4000-8000-000000000202';
  d_captain constant uuid := '0000de00-0000-4000-8000-000000000203';
  d_lead constant uuid := '0000de00-0000-4000-8000-000000000301';
  today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  d_shift uuid;
begin
  if pw = 'PASTE-DEMO-PASSWORD' or length(pw) < 10 then
    raise exception 'Put the demo password from the sheet (10+ characters) in the pw line first. Nothing was created.';
  end if;
  if exists (select 1 from public.admins where lower(email) in ('demo.admin@cphia-demo.invalid',
      'demo.supervisor@cphia-demo.invalid', 'demo.captain@cphia-demo.invalid')
      and id not in (d_admin, d_supervisor, d_captain)) then
    raise exception 'Another account already uses a demo email. Nothing was created.';
  end if;

  -- Staff accounts. Desk sign-in: email and the demo password.
  insert into public.admins (id, email, full_name, role, role_key, status, permissions, password_hash)
  values
    (d_admin, 'demo.admin@cphia-demo.invalid', 'Demo Admin', 'admin', 'admin', 'active',
      array['dashboard','dashboard.metrics','dashboard.gender','dashboard.gender_sector','dashboard.age',
        'dashboard.education','dashboard.sectors','dashboard.floor','dashboard.recent',
        'teams','teams.view','teams.create','teams.edit','teams.members',
        'attendance','attendance.view','attendance.mark','attendance.submit','attendance.verify','attendance.reports',
        'shifts','shifts.view','shifts.create','shifts.edit',
        'floor','floor.view','floor.teams','floor.locations','floor.request','floor.zones',
        'cohorts','cohorts.view','alerts','alerts.view','alerts.manage',
        'courses','courses.learn','courses.monitor','courses.attendance','courses.author','courses.manage',
        'forms','forms.view','forms.responses','staffing','staffing.view','hours','hours.view',
        'broadcasts','broadcasts.view','broadcasts.send','lost_found','lost_found.view','lost_found.report'],
      extensions.crypt(pw, extensions.gen_salt('bf'))),
    (d_supervisor, 'demo.supervisor@cphia-demo.invalid', 'Demo Supervisor', 'admin', 'supervisor', 'active',
      array['dashboard','dashboard.metrics','dashboard.floor','teams','teams.view','attendance','attendance.view',
        'attendance.mark','attendance.submit','shifts','shifts.view','floor','floor.view','floor.teams',
        'alerts','alerts.view','courses.learn','courses.monitor','courses.attendance'],
      extensions.crypt(pw, extensions.gen_salt('bf'))),
    (d_captain, 'demo.captain@cphia-demo.invalid', 'Demo Captain', 'admin', 'zone_captain', 'active',
      array['dashboard','dashboard.metrics','dashboard.floor','teams','teams.view','attendance','attendance.view',
        'attendance.mark','shifts','shifts.view','floor','floor.view','floor.teams','floor.locations','floor.request',
        'alerts','alerts.view','courses.learn','courses.monitor'],
      extensions.crypt(pw, extensions.gen_salt('bf')))
  on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, role = excluded.role,
    role_key = excluded.role_key, status = 'active', permissions = excluded.permissions,
    password_hash = excluded.password_hash;

  -- The demo d_event and its one d_team: Demo Supervisor over Demo Captain.
  insert into public.ops_cohorts (id, name, code, status)
  values (d_event, 'CPHIA demo d_event (not real)', 'DEMO-CPHIA', 'active')
  on conflict (id) do update set status = 'active';
  insert into public.ops_teams (id, cohort_id, name, status, supervisor_admin_id)
  values (d_team, d_event, 'Demo Hall (not real)', 'active', d_supervisor)
  on conflict (id) do update set status = 'active', supervisor_admin_id = d_supervisor;
  insert into public.ops_team_leads (id, team_id, admin_id, role)
  values (d_lead, d_team, d_captain, 'zone_captain')
  on conflict (team_id, admin_id) do nothing;

  -- Volunteers. Portal sign-in: registration ID, email and phone.
  -- Volunteers 1 and 2 report to Demo Captain; volunteer 3 has no captain (a drill shows it as a gap).
  insert into public.registrations (id, registration_id, first_name, last_name, full_name_amharic, sex, age, phone,
    email, residence_region, residence_detail, education_level, emergency_name, emergency_phone,
    emergency_relationship, sector, idempotency_key, review_status)
  select ('0000de00-0000-4000-8000-00000000040' || n)::uuid, 'DEMO-000' || n, 'Demo', 'Volunteer ' || n,
    'ሙከራ ' || n, case when n = 2 then 'Female' else 'Male' end, 25, '+25190000090' || n,
    'demo.volunteer' || n || '@cphia-demo.invalid', 'Addis Ababa', 'Demo only', 'Degree', 'Demo Contact',
    '+25191000090' || n, 'Friend', 'Protocol', ('0000de00-0000-4000-8000-00000000050' || n)::uuid, 'approved'
  from generate_series(1, 3) n
  on conflict (id) do update set review_status = 'approved';
  insert into public.ops_cohort_members (registration_id, cohort_id)
  select ('0000de00-0000-4000-8000-00000000040' || n)::uuid, d_event from generate_series(1, 3) n
  on conflict do nothing;
  insert into public.ops_team_members (team_id, registration_id)
  select d_team, ('0000de00-0000-4000-8000-00000000040' || n)::uuid from generate_series(1, 3) n
  on conflict do nothing;
  update public.ops_team_members set captain_lead_id = d_lead
  where team_id = d_team and registration_id in ('0000de00-0000-4000-8000-000000000401', '0000de00-0000-4000-8000-000000000402')
    and captain_lead_id is distinct from d_lead;

  -- Today's all-day demo d_shift, so Live Tracking and alerts have people on duty. Re-run on later days.
  delete from public.ops_shifts where team_id = d_team and name = 'Demo day shift' and shift_date <> today;
  select id into d_shift from public.ops_shifts where team_id = d_team and name = 'Demo day shift' and shift_date = today;
  if d_shift is null then
    insert into public.ops_shifts (id, cohort_id, team_id, name, kind, shift_date, start_time, end_time, location, sheet_status)
    values (gen_random_uuid(), d_event, d_team, 'Demo day shift', 'ops', today, '00:00:00', '23:59:00', 'AICC', 'open')
    returning id into d_shift;
  end if;
  insert into public.ops_attendance (shift_id, registration_id, status, checked_in_at)
  select d_shift, ('0000de00-0000-4000-8000-00000000040' || n)::uuid, 'present', now() from generate_series(1, 3) n
  on conflict (shift_id, registration_id) do nothing;

  -- One active zone around the AICC pin, so captains can try zone tools at once.
  insert into public.tracking_entries (kind, key, value, updated)
  values ('zone', 'demo-hall-zone', jsonb_build_object(
    'id', 'demo-hall-zone', 'team', d_team, 'name', 'Demo Hall zone',
    'points', jsonb_build_array(jsonb_build_object('lat', 9.0240862, 'lng', 38.851157)), 'radius', 120,
    'kind', 'boundary', 'status', 'active', 'version', 1), floor(extract(epoch from now()) * 1000))
  on conflict (kind, key) do nothing;
  update public.tracking_revision set revision = gen_random_uuid() where singleton;
end $$;

commit;

select 'Demo ready' as result,
  (select count(*) from public.admins where email like '%@cphia-demo.invalid' and status = 'active') as demo_staff,
  (select count(*) from public.registrations where registration_id like 'DEMO-%') as demo_volunteers,
  (select count(*) from public.leadership_scope where team_id = '0000de00-0000-4000-8000-000000000101') as chain_links,
  (select count(*) from public.ops_shifts where team_id = '0000de00-0000-4000-8000-000000000101'
     and shift_date = (now() at time zone 'Africa/Addis_Ababa')::date) as shift_today;
