begin;

-- References are to a placement, never a reusable admin or registration ID.
alter table public.ops_team_members
  add column captain_lead_id uuid references public.ops_team_leads(id) on delete set null,
  add column cover_lead_id uuid references public.ops_team_leads(id) on delete set null,
  add column cover_until timestamptz;

create table public.ops_assignment_history (
  id bigint generated always as identity primary key,
  team_id uuid not null,
  member_id uuid not null,
  actor_id uuid,
  registration_id uuid not null,
  previous_lead uuid,
  next_lead uuid,
  previous_cover uuid,
  next_cover uuid,
  cover_until timestamptz,
  changed_at timestamptz not null default now()
);
create index assignment_history_team on public.ops_assignment_history(team_id,id desc);
alter table public.ops_assignment_history enable row level security;
revoke all on public.ops_assignment_history from public, anon, authenticated;
grant select,insert on public.ops_assignment_history to service_role;

create function public.record_lead_assignment() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if tg_op='DELETE' then
    if old.captain_lead_id is null and old.cover_lead_id is null then return old; end if;
  elsif (old.captain_lead_id,old.cover_lead_id,old.cover_until) is not distinct from
    (new.captain_lead_id,new.cover_lead_id,new.cover_until) then return new;
  end if;
  insert into ops_assignment_history(team_id,member_id,actor_id,registration_id,previous_lead,
    next_lead,previous_cover,next_cover,cover_until)
  values(old.team_id,old.id,nullif(current_setting('cphia.assignment_actor',true),'')::uuid,
    old.registration_id,old.captain_lead_id,new.captain_lead_id,old.cover_lead_id,new.cover_lead_id,new.cover_until);
  return null;
end $$;
create trigger audit_lead_assignment after update or delete on public.ops_team_members
for each row execute function public.record_lead_assignment();

create function public.assign_captain(p_actor uuid,p_team uuid,p_members uuid[],p_lead uuid,p_until timestamptz)
returns void language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  if coalesce(cardinality(p_members),0) not between 1 and 1000
     or (p_until is not null and (p_lead is null or p_until <= now() or not isfinite(p_until)))
     or not exists(select from ops_teams t join ops_cohorts c on c.id=t.cohort_id
        where t.id=p_team and t.status='active' and c.status <> 'closed'
        and (c.ends_on is null or c.ends_on >= (now() at time zone 'Africa/Addis_Ababa')::date))
  then raise exception 'Invalid assignment'; end if;
  if p_lead is not null then
    perform 1 from ops_team_leads l join admins a on a.id=l.admin_id
      where l.id=p_lead and l.team_id=p_team and a.status='active'
      and a.role_key in ('zone_captain','co_zone_captain') for share;
    if not found then raise exception 'Invalid lead'; end if;
  end if;
  perform set_config('cphia.assignment_actor',p_actor::text,true);
  update ops_team_members set
    captain_lead_id=case when p_until is null then p_lead else captain_lead_id end,
    cover_lead_id=case when p_until is not null then p_lead end, cover_until=p_until
    where team_id=p_team and id=any(p_members)
      and (p_until is null or captain_lead_id is distinct from p_lead);
  get diagnostics n = row_count;
  if n <> cardinality(p_members) then raise exception 'Invalid roster selection'; end if;
end $$;

-- The same access relation powers the roster, map, alerts, training and attendance.
create view public.leadership_scope with (security_invoker=true) as
select t.id team_id,t.cohort_id,t.name team_name,m.registration_id,a.id admin_id,
  a.role_key,ca.id captain_id,ca.full_name captain_name
from public.ops_teams t
join public.ops_cohorts c on c.id=t.cohort_id
join public.ops_team_members m on m.team_id=t.id
join public.registrations r on r.id=m.registration_id and r.review_status='approved'
left join public.ops_team_leads l on l.team_id=t.id and l.id=
  case when m.cover_lead_id is not null and m.cover_until>now() then m.cover_lead_id else m.captain_lead_id end
left join public.admins ca on ca.id=l.admin_id and ca.status='active' and ca.role_key in ('zone_captain','co_zone_captain')
join public.admins a on a.status='active' and
  (a.id=ca.id or (a.role_key in ('supervisor','co_supervisor') and a.id in(t.supervisor_admin_id,t.co_supervisor_admin_id)))
where t.status='active' and c.status <> 'closed'
  and (c.ends_on is null or c.ends_on >= (now() at time zone 'Africa/Addis_Ababa')::date)
  and not exists(select from public.ops_cohort_members cm where cm.cohort_id=c.id
    and cm.registration_id=m.registration_id and cm.status in ('withdrawn','declined'));

create function public.lead_attendance(p_actor uuid,p_shift uuid,p_person uuid,p_status text)
returns void language plpgsql set search_path = public, pg_temp as $$
declare s ops_shifts%rowtype;
begin
  select * into s from ops_shifts where id=p_shift and kind='ops' and sheet_status='open' for update;
  if not found then raise exception 'Sheet unavailable'; end if;
  perform 1 from ops_team_members where team_id=s.team_id and (p_person is null or registration_id=p_person) for share;
  if p_person is null and p_status='submit' then
    if not exists(select from leadership_scope where admin_id=p_actor and team_id=s.team_id
      and cohort_id=s.cohort_id and role_key in ('supervisor','co_supervisor'))
    then raise exception 'Not assigned'; end if;
    insert into ops_attendance(shift_id,registration_id,status,marked_by)
      select s.id,registration_id,'absent',p_actor from leadership_scope
      where admin_id=p_actor and team_id=s.team_id and cohort_id=s.cohort_id
      on conflict(shift_id,registration_id) do nothing;
    update ops_shifts set sheet_status='submitted',submitted_by=p_actor,submitted_at=now() where id=s.id;
  else
    if not exists(select from leadership_scope where admin_id=p_actor and team_id=s.team_id
      and cohort_id=s.cohort_id and registration_id=p_person)
    then raise exception 'Not assigned'; end if;
    insert into ops_attendance(shift_id,registration_id,status,marked_by,checked_in_at)
    values(s.id,p_person,p_status,p_actor,case when p_status in ('present','late') then now() end)
    on conflict(shift_id,registration_id) do update set status=excluded.status,marked_by=p_actor,
      checked_in_at=excluded.checked_in_at,updated_at=now();
  end if;
end $$;

revoke all on public.leadership_scope from public, anon, authenticated;
grant select on public.leadership_scope to service_role;
revoke all on function public.assign_captain(uuid,uuid,uuid[],uuid,timestamptz),
 public.lead_attendance(uuid,uuid,uuid,text),public.record_lead_assignment() from public,anon,authenticated;
grant execute on function public.assign_captain(uuid,uuid,uuid[],uuid,timestamptz),
 public.lead_attendance(uuid,uuid,uuid,text) to service_role;

-- One snapshot avoids mixing a prior assignment with new attendance data.
create function public.lead_roster(p_actor uuid) returns jsonb language sql stable
set search_path=public,pg_temp as $$
with scope as (select * from leadership_scope where admin_id=p_actor),
teams as (select distinct team_id,team_name,cohort_id from scope)
select coalesce(jsonb_agg(jsonb_build_object('id',t.team_id,'name',t.team_name,'event',c.code,
  'members',(select jsonb_agg(jsonb_build_object('id',r.id,'code',r.registration_id,
    'name',concat_ws(' ',r.first_name,r.middle_name,r.last_name),'sector',r.sector,
    'captain',x.captain_name) order by r.first_name,r.id)
    from scope x join registrations r on r.id=x.registration_id where x.team_id=t.team_id),
  'shifts',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,
    'date',s.shift_date,'start',s.start_time,'end',s.end_time,'location',s.location,'status',s.sheet_status,
    'marks',coalesce((select jsonb_object_agg(a.registration_id,a.status)
      from ops_attendance a join scope x on x.registration_id=a.registration_id and x.team_id=t.team_id
      where a.shift_id=s.id),'{}'::jsonb)) order by s.shift_date desc,s.start_time desc)
    from ops_shifts s where s.team_id=t.team_id and s.cohort_id=t.cohort_id and s.kind='ops'),'[]'::jsonb)
) order by t.team_name,t.team_id),'[]'::jsonb)
from teams t join ops_cohorts c on c.id=t.cohort_id
$$;
revoke all on function public.lead_roster(uuid) from public,anon,authenticated;
grant execute on function public.lead_roster(uuid) to service_role;
commit;
