begin;
alter table public.ops_cohorts add column if not exists block_untrained boolean not null default false;

-- Published curricula are immutable. A revision is a new draft and assignment.
create table if not exists public.training_courses (
 id uuid primary key default gen_random_uuid(),
 cohort_id uuid not null references public.ops_cohorts(id),
 author uuid references public.admins(id) on delete set null,
 status text not null default 'draft' check(status in ('draft','published','archived')),
 content jsonb not null,
 revision int not null default 1,
 created_at timestamptz not null default now()
);
create table if not exists public.training_enrollments (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references public.training_courses(id),
 registration_id uuid references public.registrations(id) on delete cascade,
 admin_id uuid references public.admins(id) on delete cascade,
 learner text generated always as (case when registration_id is null then 'a:'||admin_id::text else 'v:'||registration_id::text end) stored,
 check(num_nonnulls(registration_id,admin_id)=1),
 unique(course_id,learner),
 progress jsonb not null default '{"done":{},"attempts":[],"positions":{}}',
 revision int not null default 1,
 assigned_at timestamptz not null default now(),
 reminded_at timestamptz,
 completed_at timestamptz,
 certificate uuid unique,
 check ((completed_at is null) = (certificate is null))
);
create index if not exists training_learner on public.training_enrollments(learner);
create index if not exists training_pending on public.training_enrollments(registration_id) where completed_at is null;

-- Minimal event directory, no contact, identity document or payment fields.
create or replace view public.training_directory with (security_invoker=true) as
with members as (
 select m.registration_id, m.cohort_id from public.ops_cohort_members m where m.status not in ('declined','withdrawn')
 union
 select r.id,c.id from public.registrations r join public.ops_cohorts c on c.code=r.cohort
 where not exists(select 1 from public.ops_cohort_members m where m.registration_id=r.id and m.cohort_id=c.id)
), leaders as (
 select id as team_id,supervisor_admin_id as admin_id from public.ops_teams
 union select id,co_supervisor_admin_id from public.ops_teams
 union select team_id,admin_id from public.ops_team_leads
)
select 'v:'||r.id::text as learner,m.cohort_id,concat_ws(' ',r.first_name,nullif(r.middle_name,''),r.last_name) as name,
 r.registration_id as code,r.sector::text as sector,'Volunteer' as role,
 array(select t.id from public.ops_team_members tm join public.ops_teams t on t.id=tm.team_id
 where t.status='active' and t.cohort_id=m.cohort_id and tm.registration_id=r.id) as teams
from members m join public.registrations r on r.id=m.registration_id where r.review_status='approved'
union all
select 'a:'||a.id::text,c.id,a.full_name,'','',
 case when a.role_key in ('supervisor','co_supervisor') then 'Supervisor' else 'Zone captain' end,
 array(select t.id from leaders l join public.ops_teams t on t.id=l.team_id where l.admin_id=a.id and t.status='active' and t.cohort_id=c.id)
from public.admins a cross join public.ops_cohorts c where a.status='active'
 and a.role_key in ('supervisor','co_supervisor','zone_captain','co_zone_captain')
 and (exists(select 1 from leaders l join public.ops_teams t on t.id=l.team_id where l.admin_id=a.id and t.cohort_id=c.id and t.status='active')
 or not exists(select 1 from leaders l join public.ops_teams t on t.id=l.team_id where l.admin_id=a.id and t.status='active'));

alter table public.training_courses enable row level security;
alter table public.training_enrollments enable row level security;
revoke all on public.training_courses,public.training_enrollments,public.training_directory from public,anon,authenticated;
grant select,insert,update on public.training_courses,public.training_enrollments to service_role;
grant select on public.training_directory to service_role;

-- Add only the new learning capabilities, preserving existing role grants.
do $$
declare k text; caps text[];
begin
 foreach k in array array['supervisor','co_supervisor','zone_captain','co_zone_captain','cohort_lead','admin'] loop
  caps:=case when k in ('admin','cohort_lead') then array['courses.learn','courses.manage']
    when k in ('supervisor','co_supervisor') then array['courses.learn','courses.monitor','courses.attendance']
    else array['courses.learn','courses.monitor'] end;
  update public.ops_roles set permissions=permissions||caps where key=k and not exists(select 1 from unnest(permissions) p where p like 'courses%');
  update public.admins set permissions=permissions||caps where role_key=k and cardinality(permissions)>0 and not exists(select 1 from unnest(permissions) p where p like 'courses%');
 end loop;
end $$;
create or replace function public.training_readiness(p_team uuid,p_people uuid[])
returns jsonb language sql stable security invoker set search_path=public as $$
 select jsonb_build_object('blocked',e.block_untrained,'pending',(
   select count(distinct r.registration_id) from training_enrollments r
   join training_courses c on c.id=r.course_id
   where c.cohort_id=e.id and c.status='published' and c.content->>'mandatory'='true'
     and r.completed_at is null and r.registration_id=any(p_people)
 ))
 from ops_teams t join ops_cohorts e on e.id=t.cohort_id where t.id=p_team
$$;
revoke all on function public.training_readiness(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.training_readiness(uuid,uuid[]) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('course-media','course-media',false,52428800,
 array['video/mp4','video/webm','audio/mpeg','application/pdf','image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
commit;
