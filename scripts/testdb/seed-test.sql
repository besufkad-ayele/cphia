-- CPHIA local TEST database seed. Fictional people and places only.
-- Never run this against the live or shared Supabase project.
-- Usage: psql ... -v pw='your-test-password' -f seed-test.sql   (safe to re-run; refreshes today's shift)
\set ON_ERROR_STOP on
select set_config('cphia.seed_pw', :'pw', false) \g /dev/null

do $$
begin
  -- Refuse to run anywhere that already holds real registrations.
  if exists (select 1 from public.registrations where registration_id not like 'TEST-%') then
    raise exception 'This database has non-test registrations. Seed refused.';
  end if;
  if length(current_setting('cphia.seed_pw')) < 10 then
    raise exception 'Choose a test password of at least 10 characters.';
  end if;
end $$;

begin;

-- Accounts. All share the password you chose.
insert into public.admins (id, email, full_name, role, role_key, status, permissions, password_hash)
select v.id::uuid, v.email, v.name, v.role, v.role_key, 'active',
  coalesce((select permissions from public.ops_roles r where r.key = v.role_key), '{}'),
  extensions.crypt(current_setting('cphia.seed_pw'), extensions.gen_salt('bf'))
from (values
  ('00000000-0000-4000-a000-000000000001', 'superadmin@cphia-test.invalid', 'Test Super Admin', 'super_admin', null),
  ('00000000-0000-4000-a000-000000000002', 'supervisor@cphia-test.invalid', 'Test Supervisor', 'admin', 'supervisor'),
  ('00000000-0000-4000-a000-000000000003', 'captain.a@cphia-test.invalid', 'Test Captain A', 'admin', 'zone_captain'),
  ('00000000-0000-4000-a000-000000000004', 'captain.b@cphia-test.invalid', 'Test Captain B', 'admin', 'zone_captain')
) as v(id, email, name, role, role_key)
on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, role = excluded.role,
  role_key = excluded.role_key, status = 'active', permissions = excluded.permissions,
  password_hash = excluded.password_hash;

-- Event and operational space.
insert into public.ops_cohorts (id, name, code, status)
values ('00000000-0000-4000-b000-000000000001', 'Zone test event', 'TEST-ZONES', 'active')
on conflict (id) do update set status = 'active';

insert into public.ops_teams (id, cohort_id, name, status, supervisor_admin_id)
values ('00000000-0000-4000-c000-000000000001', '00000000-0000-4000-b000-000000000001',
  'AICC Main Hall (test)', 'active', '00000000-0000-4000-a000-000000000002')
on conflict (id) do update set status = 'active', supervisor_admin_id = excluded.supervisor_admin_id;

-- A second space with no shift, for pre-event zone setup.
insert into public.ops_teams (id, cohort_id, name, status)
values ('00000000-0000-4000-c000-000000000002', '00000000-0000-4000-b000-000000000001',
  'AICC East Hall (test, no shifts)', 'active')
on conflict (id) do nothing;

insert into public.ops_team_leads (id, team_id, admin_id, role) values
  ('00000000-0000-4000-d000-000000000003', '00000000-0000-4000-c000-000000000001', '00000000-0000-4000-a000-000000000003', 'zone_captain'),
  ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-c000-000000000001', '00000000-0000-4000-a000-000000000004', 'zone_captain')
on conflict (team_id, admin_id) do nothing;

-- Volunteers. Portal sign-in uses the email, phone and registration ID shown here.
insert into public.registrations (id, registration_id, first_name, last_name, full_name_amharic, sex, age, phone,
  email, residence_region, residence_detail, education_level, emergency_name, emergency_phone,
  emergency_relationship, sector, idempotency_key, review_status)
select ('00000000-0000-4000-e000-00000000000' || n)::uuid, 'TEST-00' || n, 'Test', 'Volunteer ' || n,
  'ሙከራ ' || n, case when n % 2 = 0 then 'Female' else 'Male' end, 25, '+25190000000' || n,
  'volunteer' || n || '@cphia-test.invalid', 'Addis Ababa', 'Test only', 'Degree', 'Test Contact',
  '+25191000000' || n, 'Friend', 'Protocol', ('00000000-0000-4000-f000-00000000000' || n)::uuid, 'approved'
from generate_series(1, 4) n
on conflict (id) do update set review_status = 'approved';

insert into public.ops_cohort_members (registration_id, cohort_id)
select ('00000000-0000-4000-e000-00000000000' || n)::uuid, '00000000-0000-4000-b000-000000000001'
from generate_series(1, 4) n
on conflict do nothing;

insert into public.ops_team_members (team_id, registration_id)
select '00000000-0000-4000-c000-000000000001', ('00000000-0000-4000-e000-00000000000' || n)::uuid
from generate_series(1, 4) n
on conflict do nothing;

-- Volunteers 1 and 2 report to Captain A, volunteer 3 to Captain B, volunteer 4 has no captain.
update public.ops_team_members m set captain_lead_id = case m.registration_id
    when '00000000-0000-4000-e000-000000000001' then '00000000-0000-4000-d000-000000000003'::uuid
    when '00000000-0000-4000-e000-000000000002' then '00000000-0000-4000-d000-000000000003'::uuid
    when '00000000-0000-4000-e000-000000000003' then '00000000-0000-4000-d000-000000000004'::uuid
  end
where m.team_id = '00000000-0000-4000-c000-000000000001'
  and m.captain_lead_id is distinct from case m.registration_id
    when '00000000-0000-4000-e000-000000000001' then '00000000-0000-4000-d000-000000000003'::uuid
    when '00000000-0000-4000-e000-000000000002' then '00000000-0000-4000-d000-000000000003'::uuid
    when '00000000-0000-4000-e000-000000000003' then '00000000-0000-4000-d000-000000000004'::uuid
  end;

-- Today's all-day shift in Addis Ababa time, so Live Tracking has people on duty.
delete from public.ops_shifts where team_id = '00000000-0000-4000-c000-000000000001' and name = 'Test day shift'
  and shift_date <> (now() at time zone 'Africa/Addis_Ababa')::date;
insert into public.ops_shifts (id, cohort_id, team_id, name, kind, shift_date, start_time, end_time, location, sheet_status)
select gen_random_uuid(), '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-c000-000000000001',
  'Test day shift', 'ops', (now() at time zone 'Africa/Addis_Ababa')::date, '00:00:00', '23:59:00', 'AICC', 'open'
where not exists (select 1 from public.ops_shifts where team_id = '00000000-0000-4000-c000-000000000001'
  and name = 'Test day shift' and shift_date = (now() at time zone 'Africa/Addis_Ababa')::date);

insert into public.ops_attendance (shift_id, registration_id, status, checked_in_at)
select s.id, ('00000000-0000-4000-e000-00000000000' || n)::uuid, 'present', now()
from public.ops_shifts s, generate_series(1, 4) n
where s.team_id = '00000000-0000-4000-c000-000000000001' and s.name = 'Test day shift'
  and s.shift_date = (now() at time zone 'Africa/Addis_Ababa')::date
on conflict (shift_id, registration_id) do nothing;

-- One active boundary around the AICC public pin, so captains can propose postings at once.
insert into public.tracking_entries (kind, key, value, updated)
values ('zone', 'test-aicc-main', jsonb_build_object(
  'id', 'test-aicc-main', 'team', '00000000-0000-4000-c000-000000000001', 'name', 'AICC main (test)',
  'points', jsonb_build_array(jsonb_build_object('lat', 9.0240862, 'lng', 38.851157)), 'radius', 120,
  'kind', 'boundary', 'status', 'active', 'version', 1), floor(extract(epoch from now()) * 1000))
on conflict (kind, key) do nothing;
update public.tracking_revision set revision = gen_random_uuid() where singleton;

commit;

select 'Seeded test data' as result,
  (select count(*) from public.leadership_scope where team_id = '00000000-0000-4000-c000-000000000001') as scope_rows,
  (select count(*) from public.ops_attendance a join public.ops_shifts s on s.id = a.shift_id
     where s.name = 'Test day shift' and s.shift_date = (now() at time zone 'Africa/Addis_Ababa')::date) as on_duty_today;
