-- Run on a staging Supabase database after 029. No changes are committed.
begin;
do $$
declare
 course uuid;
 person uuid;
 event uuid;
 space uuid;
 receipt uuid;
 result jsonb;
begin
 if not exists(select 1 from storage.buckets where id='course-media' and not public) then
   raise exception 'Private media bucket missing';
 end if;
 if has_table_privilege('anon','public.training_courses','select')
    or has_table_privilege('authenticated','public.training_enrollments','update')
    or has_table_privilege('authenticated','public.training_directory','select') then
   raise exception 'Unexpected direct access to training records';
 end if;
 select t.id,t.cohort_id,substring(d.learner from 3)::uuid into space,event,person
 from public.ops_teams t join public.training_directory d on d.cohort_id=t.cohort_id
 where d.role='Volunteer' and t.status='active' limit 1;
 if person is null then raise exception 'Test requires a staging event with an active team and approved volunteer'; end if;
 insert into public.training_courses(cohort_id,status,content)
 values(event,'published','{"mandatory":true,"title":"Rollback check"}') returning id into course;
 insert into public.training_enrollments(course_id,registration_id) values(course,person)
 returning id into receipt;
 insert into public.training_enrollments(course_id,registration_id) values(course,person)
 on conflict(course_id,learner) do nothing;
 if (select count(*) from public.training_enrollments where course_id=course and learner='v:'||person::text)<>1 then
   raise exception 'Learner identity or duplicate handling failed';
 end if;
 update public.ops_cohorts set block_untrained=true where id=event;
 result:=public.training_readiness(space,array[person]);
 if result is distinct from '{"pending":1,"blocked":true}'::jsonb then
   raise exception 'Unexpected readiness result %',result;
 end if;
 update public.training_enrollments set completed_at=now(),certificate=gen_random_uuid() where id=receipt;
 if not exists(select 1 from public.training_enrollments where id=receipt and certificate is not null) then
   raise exception 'Certificate was not stored';
 end if;
end $$;
rollback;
