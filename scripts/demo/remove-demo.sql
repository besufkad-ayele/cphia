-- Removes everything seed-demo.sql created, and everything the demo accounts created inside the demo
-- event: messages, alerts, drills, course records, live-tracking rows, lost-and-found reports.
-- Real records are kept. A real alert that a demo account worked on keeps its history.
-- Run it in the Supabase SQL editor as the super admin before the event goes live.

begin;

do $$
declare
  d_event constant uuid := '0000de00-0000-4000-8000-000000000001';
  d_team constant uuid := '0000de00-0000-4000-8000-000000000101';
  d_staff constant uuid[] := array['0000de00-0000-4000-8000-000000000201', '0000de00-0000-4000-8000-000000000202',
    '0000de00-0000-4000-8000-000000000203']::uuid[];
  d_volunteers constant uuid[] := array['0000de00-0000-4000-8000-000000000401', '0000de00-0000-4000-8000-000000000402',
    '0000de00-0000-4000-8000-000000000403']::uuid[];
  d_people text[];
  d_ids text[];
begin
  select array_agg('a:' || x) into d_people from unnest(d_staff) x;
  d_people := d_people || (select array_agg('v:' || x) from unnest(d_volunteers) x);
  d_ids := (select array_agg(x::text) from unnest(d_staff || d_volunteers || array[d_event, d_team]) x);

  if to_regclass('public.training_enrollments') is not null then
    if to_regclass('public.training_dispatch') is not null then
      delete from public.training_dispatch d using public.training_enrollments e
      where (e.learner = any(d_people) or e.course_id in (select id from public.training_courses where cohort_id = d_event))
        and position(e.id::text in d.id) > 0;
    end if;
    delete from public.training_enrollments
    where learner = any(d_people) or course_id in (select id from public.training_courses where cohort_id = d_event);
    delete from public.training_courses where cohort_id = d_event;
  end if;
  if to_regclass('public.training_delivery') is not null then
    delete from public.training_delivery where learner = any(d_people);
  end if;

  if to_regclass('public.chain_drills') is not null then
    delete from public.chain_drill_links where volunteer = any(d_volunteers) or team_id = d_team;
    delete from public.chain_drills where event = d_event;
  end if;

  if to_regclass('public.team_messages') is not null then
    delete from public.team_messages where sender = any(d_staff);
    delete from public.team_message_recipients where person = any(d_people);
  end if;

  if to_regclass('public.alert_incidents') is not null then
    delete from public.alert_incidents where record->>'reporter' = any(d_people) or record->'area'->>'id' = d_team::text;
    delete from public.alert_coordination
    where key = any(array(select 'duty:' || p from unnest(d_people) p))
       or key in ('broadcast:' || d_team, 'emergency:' || d_event)
       or value->>'responder' = any(d_people);
    delete from public.alert_responders where admin_id = any(d_staff);
  end if;

  if to_regclass('public.tracking_entries') is not null then
    delete from public.tracking_entries t
    where exists (select 1 from unnest(d_ids) i where position(i in t.key) > 0)
       or t.value::text like '%' || d_team::text || '%'
       or exists (select 1 from unnest(d_volunteers) v where t.value::text like '%' || v::text || '%');
    update public.tracking_revision set revision = gen_random_uuid() where singleton;
  end if;
  if to_regclass('public.tracking_zone_history') is not null then
    delete from public.tracking_zone_history where team_id = d_team::text;
  end if;
  if to_regclass('public.tracking_signal') is not null then
    delete from public.tracking_signal where d_team::text = any(teams::text[]);
  end if;
  if to_regclass('public.ops_assignment_history') is not null then
    delete from public.ops_assignment_history where team_id = d_team or registration_id = any(d_volunteers);
  end if;

  delete from public.ops_lost_found_reports
  where team_id = d_team or cohort_id = d_event or reporter_registration_id = any(d_volunteers) or reporter_admin_id = any(d_staff);
  delete from public.ops_broadcasts where cohort_id = d_event or shift_id in (select id from public.ops_shifts where team_id = d_team);
  delete from public.ops_forms where cohort_id = d_event;
  delete from public.devices where registration_id = any(d_volunteers);
  delete from public.ops_activity_log where actor_id = any(d_staff);
  delete from public.audit_log where admin_id = any(d_staff);
  delete from public.export_presets where admin_id = any(d_staff);

  -- People, d_team and d_event. Attendance, shifts, memberships and sessions go with them.
  delete from public.ops_shifts where team_id = d_team or cohort_id = d_event;
  delete from public.ops_teams where id = d_team;
  delete from public.ops_cohorts where id = d_event;
  delete from public.registrations where id = any(d_volunteers);
  delete from public.admins where id = any(d_staff);
end $$;

commit;

select 'Demo removed' as result,
  (select count(*) from public.admins where email like '%@cphia-demo.invalid') as demo_staff_left,
  (select count(*) from public.registrations where registration_id like 'DEMO-%') as demo_volunteers_left,
  (select count(*) from public.ops_cohorts where code = 'DEMO-CPHIA') as demo_events_left;
