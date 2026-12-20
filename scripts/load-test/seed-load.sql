-- CPHIA load test seed for the LOCAL TEST database only. Fictional people.
-- Usage (via the kit): bash scripts/testdb/cphia-testdb.sh load-seed 650
-- Creates N volunteers TEST-L00001… in "Load test space (AICC)", checked in today,
-- split between Test Captain A and B, supervised by the test supervisor.
-- Re-running replaces the load data. Run load-clean.sql to remove it.
\set ON_ERROR_STOP on
select set_config('cphia.load_n', :'n', false) \g /dev/null

do $$
begin
  if exists (select 1 from public.registrations where registration_id not like 'TEST-%') then
    raise exception 'This database has non-test registrations. Load seed refused.';
  end if;
  if not exists (select 1 from public.admins where id = '00000000-0000-4000-a000-000000000002') then
    raise exception 'Run the normal test seed first.';
  end if;
  if current_setting('cphia.load_n')::int not between 1 and 10000 then
    raise exception 'Choose between 1 and 10000 volunteers.';
  end if;
end $$;

begin;
delete from public.ops_teams where id = '00000000-0000-4000-c000-0000000000ff';
delete from public.registrations where registration_id like 'TEST-L%';

insert into public.ops_teams (id, cohort_id, name, status, supervisor_admin_id)
values ('00000000-0000-4000-c000-0000000000ff', '00000000-0000-4000-b000-000000000001',
  'Load test space (AICC)', 'active', '00000000-0000-4000-a000-000000000002');
insert into public.ops_team_leads (team_id, admin_id, role) values
  ('00000000-0000-4000-c000-0000000000ff', '00000000-0000-4000-a000-000000000003', 'zone_captain'),
  ('00000000-0000-4000-c000-0000000000ff', '00000000-0000-4000-a000-000000000004', 'zone_captain');

insert into public.registrations (id, registration_id, first_name, last_name, full_name_amharic, sex, age, phone,
  email, residence_region, residence_detail, education_level, emergency_name, emergency_phone,
  emergency_relationship, sector, idempotency_key, review_status)
select gen_random_uuid(), 'TEST-L' || lpad(n::text, 5, '0'), 'Load', 'Volunteer ' || n, 'ሙከራ', 'Female', 25,
  '+2519' || lpad((10000000 + n)::text, 8, '0'), 'load' || n || '@cphia-test.invalid', 'Addis Ababa', 'Test only',
  'Degree', 'Test Contact', '+251911000000', 'Friend', 'Protocol', gen_random_uuid(), 'approved'
from generate_series(1, current_setting('cphia.load_n')::int) n;

insert into public.ops_cohort_members (registration_id, cohort_id)
select id, '00000000-0000-4000-b000-000000000001' from public.registrations where registration_id like 'TEST-L%';

insert into public.ops_team_members (team_id, registration_id, captain_lead_id)
select '00000000-0000-4000-c000-0000000000ff', r.id,
  (select l.id from public.ops_team_leads l where l.team_id = '00000000-0000-4000-c000-0000000000ff'
     and l.admin_id = case when right(r.registration_id, 1)::int % 2 = 0
       then '00000000-0000-4000-a000-000000000003'::uuid else '00000000-0000-4000-a000-000000000004'::uuid end)
from public.registrations r where r.registration_id like 'TEST-L%';

insert into public.ops_shifts (id, cohort_id, team_id, name, kind, shift_date, start_time, end_time, location, sheet_status)
values (gen_random_uuid(), '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-c000-0000000000ff',
  'Load test shift', 'ops', (now() at time zone 'Africa/Addis_Ababa')::date, '00:00:00', '23:59:00', 'AICC', 'open');
insert into public.ops_attendance (shift_id, registration_id, status, checked_in_at)
select s.id, r.id, 'present', now()
from public.ops_shifts s, public.registrations r
where s.team_id = '00000000-0000-4000-c000-0000000000ff' and r.registration_id like 'TEST-L%';

insert into public.tracking_entries (kind, key, value, updated)
values ('zone', 'test-load-aicc', jsonb_build_object(
  'id', 'test-load-aicc', 'team', '00000000-0000-4000-c000-0000000000ff', 'name', 'Load test zone',
  'points', jsonb_build_array(jsonb_build_object('lat', 9.0240862, 'lng', 38.851157)), 'radius', 150,
  'kind', 'boundary', 'status', 'active', 'version', 1), floor(extract(epoch from now()) * 1000))
on conflict (kind, key) do nothing;
update public.tracking_revision set revision = gen_random_uuid() where singleton;
commit;

select count(*) as load_volunteers from public.registrations where registration_id like 'TEST-L%';
