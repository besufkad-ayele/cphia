-- Private Live Floor storage. All access goes through the server's role-checked routes.
begin;
create table if not exists public.tracking_entries (
  kind text not null,
  key text not null,
  value jsonb not null,
  updated bigint not null,
  primary key (kind,key)
);
create index if not exists tracking_entries_age on public.tracking_entries(updated);
create table if not exists public.tracking_revision (
  singleton boolean primary key default true check(singleton),
  revision uuid not null default gen_random_uuid()
);
insert into public.tracking_revision(singleton) values(true) on conflict do nothing;
alter table public.tracking_entries enable row level security;
alter table public.tracking_revision enable row level security;
revoke all on public.tracking_entries, public.tracking_revision from public, anon, authenticated;
grant select,insert,update,delete on public.tracking_entries to service_role;
grant select,update on public.tracking_revision to service_role;

-- A single statement keeps the revision and its rows on the same MVCC snapshot.
-- A scalar result avoids PostgREST truncating large rosters at its row limit.
create or replace function public.tracking_snapshot(p_view text, p_key text, p_sent text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('revision',r.revision,'entries',coalesce((
    select jsonb_agg(jsonb_build_array(kind,key,value))
    from public.tracking_entries
    where case p_view
      when 'revision' then kind='config' and key='board-revision'
      when 'pair' then kind='pair' and key=p_key
      when 'subscribers' then kind='incident-opt-in'
      when 'device' then (kind in ('push','telegram','incident-opt-in') and key=p_key)
                         or (kind='sent' and key=any(p_sent))
      when 'history' then kind in ('member','check','zone','zoneChange','review','config','sync','stream','consent','previous')
                         or (kind in ('presets','seen','telegram') and key=p_key)
      when 'board' then kind in ('zone','config','sync','stream','consent','previous')
        or (kind in ('presets','seen','telegram') and key=p_key)
        or (kind='member' and (value->>'end')::bigint >= extract(epoch from now())*1000 - 86400000)
        or (kind='check' and (value->>'due')::bigint >= extract(epoch from now())*1000 - 86400000)
      else false end
  ),'[]'::jsonb)) from public.tracking_revision r where singleton;
$$;

-- Reject stale batches atomically, including deletes, so a late reading cannot
-- overwrite a withdrawal, concurrent check, device link or changed boundary.
create or replace function public.tracking_commit(p_revision uuid, p_changes jsonb, p_prune boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_revision uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  cutoff bigint;
  pruned integer := 0;
begin
  select revision into strict current_revision from public.tracking_revision where singleton for update;
  if current_revision is distinct from p_revision then return false; end if;
  -- Independent delivery reservations can share a revision, but only the
  -- first worker to claim a given message may contact the provider.
  if exists(select 1 from jsonb_array_elements(p_changes) c
    join public.tracking_entries t on t.kind='sent' and t.key=c->>1
    where c->>0='sent' and jsonb_array_length(c)=3) then return false; end if;
  delete from public.tracking_entries t using jsonb_array_elements(p_changes) c
    where jsonb_array_length(c)=2 and t.kind=c->>0 and t.key=c->>1;
  insert into public.tracking_entries(kind,key,value,updated)
    select c->>0,c->>1,c->2,stamp from jsonb_array_elements(p_changes) c where jsonb_array_length(c)=3
    on conflict(kind,key) do update set value=excluded.value,updated=excluded.updated;
  if p_prune then
    cutoff := stamp - 86400000::bigint * coalesce((select (value->>'retention')::int
      from public.tracking_entries where kind='config' and key='settings'),30);
    delete from public.tracking_entries where (kind not in ('config','zone') and updated < cutoff)
      or (kind='check' and (value->>'due')::bigint < cutoff)
      or (kind='pair' and (value->>'expires')::bigint < stamp);
    get diagnostics pruned = row_count;
  end if;
  if pruned > 0 or exists(select 1 from jsonb_array_elements(p_changes) c where c->>0 not in ('audit','sent')) then
    update public.tracking_revision set revision=gen_random_uuid() where singleton;
  end if;
  return true;
end;
$$;
revoke execute on function public.tracking_snapshot(text,text,text[]), public.tracking_commit(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.tracking_snapshot(text,text,text[]), public.tracking_commit(uuid,jsonb,boolean) to service_role;
commit;
