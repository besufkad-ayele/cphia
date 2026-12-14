begin;
-- Reuse the approved event directory. A null course only matches opted-in future assignments.
create or replace function public.training_apply_audience(p_course uuid, p_learner text)
returns void language sql security invoker set search_path=public,pg_temp as $$
 with recursive targets as (
   select c.id,c.cohort_id,c.content->'audience' as rule
   from training_courses c
   where c.status='published' and c.content ? 'audience'
     and (c.id=p_course or (p_course is null and c.content->'audience'->>'automatic'='true'))
 ), matches as (
   select distinct t.id,t.cohort_id,d.learner
   from targets t join training_directory d on d.cohort_id=t.cohort_id
   where (p_learner is null or d.learner=p_learner)
     and (t.rule->>'everyone'='true' or (t.rule->'roles') ? d.role
       or (t.rule->'sectors') ? d.sector or (t.rule->'individuals') ? d.learner
       or (t.rule->'teams') ?| d.teams::text[])
 ), path(id,cohort_id,learner) as (
   select * from matches
   union
   select req.id,p.cohort_id,p.learner from path p
   join training_courses c on p.id=c.id
   join training_courses req on req.cohort_id=p.cohort_id and req.status='published'
     and (c.content->'prerequisites') ? req.id::text
 )
 insert into training_enrollments(course_id,registration_id,admin_id)
 select id,case when learner like 'v:%' then substring(learner from 3)::uuid end,
           case when learner like 'a:%' then substring(learner from 3)::uuid end
 from path order by id,learner on conflict(course_id,learner) do nothing
$$;
create or replace function public.training_publish_targeted(p_course uuid,p_revision integer)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update training_courses set status='published',revision=revision+1
 where id=p_course and status='draft' and revision=p_revision and content ? 'audience';
 if not found then return false; end if;
 perform training_apply_audience(p_course,null);
 return true;
end $$;
revoke all on function public.training_publish_targeted(uuid,integer),public.training_apply_audience(uuid,text) from public,anon,authenticated;
grant execute on function public.training_publish_targeted(uuid,integer),public.training_apply_audience(uuid,text) to service_role;

create or replace function public.training_roster_changed() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare who text;
begin
 if not exists(select 1 from public.training_courses where status='published' and content->'audience'->>'automatic'='true') then return null; end if;
 case tg_table_name
   when 'registrations' then who:='v:'||new.id;
   when 'admins' then who:='a:'||new.id;
   when 'ops_team_leads' then who:='a:'||new.admin_id;
   when 'ops_teams' then
     if new.supervisor_admin_id is not null then perform public.training_apply_audience(null,'a:'||new.supervisor_admin_id); end if;
     who:='a:'||new.co_supervisor_admin_id;
     if tg_op='UPDATE' and new.status='active' and (old.status is distinct from new.status or old.cohort_id is distinct from new.cohort_id) then
       perform public.training_apply_audience(null,null);
       return null;
     end if;
   else who:='v:'||new.registration_id;
 end case;
 if who is not null then perform public.training_apply_audience(null,who); end if;
 return null;
end $$;
revoke all on function public.training_roster_changed() from public,anon,authenticated;
drop trigger if exists training_new_volunteer on public.registrations;
create trigger training_new_volunteer after insert or update of review_status,cohort,sector on public.registrations for each row execute function public.training_roster_changed();
drop trigger if exists training_new_leader on public.admins;
create trigger training_new_leader after insert or update of status,role_key on public.admins for each row execute function public.training_roster_changed();
drop trigger if exists training_event_member on public.ops_cohort_members;
create trigger training_event_member after insert or update of status,cohort_id,registration_id on public.ops_cohort_members for each row execute function public.training_roster_changed();
drop trigger if exists training_space_member on public.ops_team_members;
create trigger training_space_member after insert or update of team_id,registration_id on public.ops_team_members for each row execute function public.training_roster_changed();
drop trigger if exists training_space_lead on public.ops_team_leads;
create trigger training_space_lead after insert or update of team_id,admin_id on public.ops_team_leads for each row execute function public.training_roster_changed();
drop trigger if exists training_space on public.ops_teams;
create trigger training_space after insert or update of supervisor_admin_id,co_supervisor_admin_id,cohort_id,status on public.ops_teams for each row execute function public.training_roster_changed();
commit;
