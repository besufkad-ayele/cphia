-- Run after 029 and 030 in staging with two approved volunteers in one event.
begin;
do $$
declare
  event uuid;
  course uuid;
  people uuid[];
  bookings uuid[];
  refused boolean := false;
begin
  select cohort_id,array_agg(distinct substring(learner from 3)::uuid)
    into event,people from training_directory where role='Volunteer'
    group by cohort_id having count(distinct learner)>=2 limit 1;
  if event is null then raise exception 'Two approved volunteers required in one event'; end if;
  insert into training_courses(cohort_id,status,content)
    values(event,'published','{"mandatory":true,"session":{"start":"2099-01-01T09:00","capacity":1},"batches":[{"start":"2099-01-02T09:00","capacity":1}]}')
    returning id into course;
  insert into training_enrollments(course_id,registration_id)
    values(course,people[1]),(course,people[2]);
  select array_agg(id) into bookings from training_enrollments where course_id=course;
  update training_enrollments set progress=progress||'{"batch":0}'::jsonb where id=bookings[1];
  begin
    update training_enrollments set progress=progress||'{"batch":0}'::jsonb where id=bookings[2];
  exception when raise_exception then
    if sqlerrm <> 'Session full' then raise; end if;
    refused := true;
  end;
  if not refused then raise exception 'Capacity was exceeded'; end if;
  update training_enrollments set progress=progress||'{"batch":1}'::jsonb where id=bookings[1];
  update training_enrollments set progress=progress||'{"batch":0}'::jsonb where id=bookings[2];
  if (select count(distinct progress->>'batch') from training_enrollments where course_id=course)<>2 then
    raise exception 'Rebooking failed';
  end if;
  perform * from training_by_sector(array[event]);
end $$;
rollback;
