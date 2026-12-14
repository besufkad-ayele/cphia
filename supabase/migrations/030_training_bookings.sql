begin;
-- Apply after 029_courses.sql. Serialize seat allocation per course.
create or replace function public.training_check_seat() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare
  curriculum jsonb;
  slot jsonb;
  idx integer := (new.progress->>'batch')::integer;
  seats integer;
begin
  if idx is null then return new; end if;
  if tg_op='UPDATE' and old.progress->>'batch'=idx::text then return new; end if;
  select content into curriculum from training_courses where id=new.course_id and status='published' for update;
  slot := case when idx=0 then curriculum->'session' else curriculum->'batches'->(idx-1) end;
  if idx<0 or slot->>'cancelled'='true' or slot->>'start' is null then raise exception 'Unknown session'; end if;
  seats := (slot->>'capacity')::integer;
  if seats>0 and (select count(*) from training_enrollments where course_id=new.course_id and id<>new.id and progress->>'batch'=idx::text)>=seats then
    raise exception 'Session full';
  end if;
  return new;
end $$;
revoke all on function public.training_check_seat() from public,anon,authenticated;
drop trigger if exists training_seat on public.training_enrollments;
create trigger training_seat before insert or update of progress on public.training_enrollments
for each row execute function public.training_check_seat();

create table if not exists public.training_delivery(
 learner text primary key,
 email boolean not null default false,
 push boolean not null default false
);
create table if not exists public.training_dispatch(
 id text primary key,
 created_at timestamptz not null default now()
);
alter table public.training_delivery enable row level security;
alter table public.training_dispatch enable row level security;
revoke all on public.training_delivery,public.training_dispatch from public,anon,authenticated;
grant select,insert,update on public.training_delivery to service_role;
grant insert,delete,select on public.training_dispatch to service_role;

create or replace function public.training_by_sector(p_events uuid[])
returns table(sector text,pending bigint)
language sql stable security invoker set search_path=public as $$
 select trim(v.sector::text),count(distinct v.id)
 from training_enrollments r
 join training_courses c on c.id=r.course_id
 join registrations v on v.id=r.registration_id
 where c.cohort_id=any(p_events) and c.status='published' and c.content->>'mandatory'='true'
 and r.completed_at is null and v.review_status='approved'
 group by trim(v.sector::text)
$$;
revoke all on function public.training_by_sector(uuid[]) from public,anon,authenticated;
grant execute on function public.training_by_sector(uuid[]) to service_role;

commit;
