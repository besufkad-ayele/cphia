-- Live tracking for up to 10,000 volunteers at once. Builds on 050.
--
-- 0. Volunteer and team reads go straight to their rows through indexes, and rows carry a
--    version number, so a read no longer scans or hashes the whole table.
-- 1. tracking_save replaces tracking_write's single lock with one lock per row (advisory,
--    held to the end of the save). Saves for different people now run at the same time.
--    Zone and settings changes take an exclusive lock that every other save shares, so a
--    reading is never judged against a zone that changes while it is being saved.
-- 2. A row a save expected to be absent is a conflict only if it now exists AND the read
--    could have seen it (tracking_in_view), so no global write counter is needed.
-- 3. Saves no longer touch one shared row for the live update signal. Each save appends
--    the teams it changed to tracking_signal; live screens reload only for their own teams.
-- 4. tracking_load (the new read) adds a 'teams' view: captains and supervisors load only
--    their teams. tracking_read (050) is left unchanged for code from before this migration.
--
-- tracking_snapshot/tracking_commit (035/036) and tracking_write (050) stay for code from
-- before this migration. Do not run old and new application code side by side for long:
-- the old functions do not see the new per-row locks.
begin;

create index if not exists tracking_member_team
  on public.tracking_entries ((value->>'team')) where kind='member';

create table if not exists public.tracking_signal (
  id bigserial primary key,
  teams text[] not null,
  at bigint not null
);
alter table public.tracking_signal enable row level security;
revoke all on public.tracking_signal from public, anon, authenticated;
grant select, insert, delete on public.tracking_signal to service_role;
grant usage on sequence public.tracking_signal_id_seq to service_role;

-- Every save gives the rows it writes a new version number. Reads return it, and a save
-- succeeds only if the rows it read still carry the same version (cheaper than hashing).
create sequence if not exists public.tracking_version;
do $$ begin
  perform setval('public.tracking_version', greatest(
    (select coalesce(max(seq), 0) from public.tracking_entries),
    (select seq from public.tracking_revision where singleton), 1) + 1000000);
end $$;
grant usage on sequence public.tracking_version to service_role;

create or replace function public.tracking_guard_value()
returns text language sql stable security invoker set search_path = '' as $$
  select md5(coalesce(string_agg(g.kind||chr(31)||g.key||chr(31)||g.value::text, chr(30) order by g.kind,g.key),''))
  from public.tracking_entries g where g.kind='zone' or (g.kind='config' and g.key='settings');
$$;

-- STABLE: every query inside sees the same snapshot as the call, so the guard and the rows agree.
-- 'person': p_key is the person. 'teams': p_key is the person, p_sent their team ids.
-- Volunteer and team reads go straight to their rows through indexes.
create or replace function public.tracking_load(p_view text, p_key text, p_sent text[])
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  recent bigint := extract(epoch from now())*1000 - 86400000;
  head jsonb;
  found jsonb;
begin
  select jsonb_build_object('revision', r.revision, 'seq', r.seq, 'guard', public.tracking_guard_value())
    into head from public.tracking_revision r where singleton;
  if p_view in ('person', 'teams') then
    with ids as (
      select key from public.tracking_entries
      where kind='member' and value->>'person'=p_key and (value->>'end')::bigint >= recent
      union
      select key from public.tracking_entries
      where p_view='teams' and kind='member' and value->>'team'=any(p_sent) and (value->>'end')::bigint >= recent
    ), picked as (
      select t.kind, t.key, t.value, t.seq from public.tracking_entries t where t.kind in ('zone','config')
      union all
      select t.kind, t.key, t.value, t.seq from public.tracking_entries t
        where (t.kind='sync' and t.key='at') or (t.kind in ('presets','seen','telegram') and t.key=p_key)
      union all
      select t.kind, t.key, t.value, t.seq from ids join public.tracking_entries t
        on t.kind in ('member','consent','previous') and t.key=ids.key
      union all
      select t.kind, t.key, t.value, t.seq from ids join public.tracking_entries t
        on t.kind='check' and t.value->>'member'=ids.key and (t.value->>'due')::bigint >= recent
      union all
      select t.kind, t.key, t.value, t.seq from ids join public.tracking_entries t
        on t.kind='stream' and t.key = any(array[ids.key, 'replay:'||ids.key, 'mobile:'||ids.key,
          'background:'||ids.key, 'hidden:'||ids.key])
    )
    select coalesce(jsonb_agg(jsonb_build_array(kind,key,value,seq::text)), '[]'::jsonb) into found from picked;
  else
    select coalesce(jsonb_agg(jsonb_build_array(t.kind,t.key,t.value,t.seq::text)), '[]'::jsonb) into found
    from public.tracking_entries t
    where case p_view
      when 'revision' then t.kind='config' and t.key='board-revision'
      when 'pair' then t.kind='pair' and t.key=p_key
      when 'subscribers' then t.kind='incident-opt-in'
      when 'device' then (t.kind in ('push','telegram','incident-opt-in') and t.key=p_key)
                         or (t.kind='sent' and t.key=any(p_sent))
      when 'replay' then (t.kind='trail' and t.value->>'member'=p_key)
        or (t.kind in ('member','consent') and t.key=p_key)
        or (t.kind='stream' and t.key='hidden:'||p_key)
        or (t.kind='config' and t.key='settings')
      when 'history' then t.kind in ('staffing','member','check','zone','zoneChange','review','config','sync','stream','consent','previous')
                         or (t.kind in ('presets','seen','telegram') and t.key=p_key)
      when 'board' then t.kind in ('zone','config','sync','stream','consent','previous')
        or (t.kind in ('presets','seen','telegram') and t.key=p_key)
        or (t.kind='member' and (t.value->>'end')::bigint >= recent)
        or (t.kind='check' and (t.value->>'due')::bigint >= recent)
      else false end;
  end if;
  return head || jsonb_build_object('entries', found);
end;
$$;

-- Whether tracking_load(p_view, p_key, p_sent) would include this row. Must match the
-- predicate above; tests compare the two over every view.
create or replace function public.tracking_in_view(p_view text, p_key text, p_sent text[], k text, ky text, v jsonb)
returns boolean language plpgsql stable security invoker set search_path = '' as $$
declare
  recent bigint := extract(epoch from now())*1000 - 86400000;
  mid text;
begin
  case p_view
    when 'revision' then return k='config' and ky='board-revision';
    when 'pair' then return k='pair' and ky=p_key;
    when 'subscribers' then return k='incident-opt-in';
    when 'device' then return (k in ('push','telegram','incident-opt-in') and ky=p_key) or (k='sent' and ky=any(p_sent));
    when 'replay' then return (k='trail' and v->>'member'=p_key) or (k in ('member','consent') and ky=p_key)
      or (k='stream' and ky='hidden:'||p_key) or (k='config' and ky='settings');
    when 'history' then return k in ('staffing','member','check','zone','zoneChange','review','config','sync','stream','consent','previous')
      or (k in ('presets','seen','telegram') and ky=p_key);
    when 'board' then return k in ('zone','config','sync','stream','consent','previous')
      or (k in ('presets','seen','telegram') and ky=p_key)
      or (k='member' and (v->>'end')::bigint >= recent)
      or (k='check' and (v->>'due')::bigint >= recent);
    when 'person', 'teams' then
      if k in ('zone','config') or (k='sync' and ky='at') or (k in ('presets','seen','telegram') and ky=p_key) then
        return true;
      end if;
      mid := case
        when k in ('member','consent','previous') then ky
        when k='check' then v->>'member'
        when k='stream' then regexp_replace(ky, '^(replay|mobile|background|hidden):', '')
        else null end;
      if mid is null or (k='check' and coalesce((v->>'due')::bigint, 0) < recent) then return false; end if;
      return exists(select 1 from public.tracking_entries m
        where m.kind='member' and m.key=mid and (m.value->>'end')::bigint >= recent
          and (m.value->>'person'=p_key or (p_view='teams' and m.value->>'team'=any(p_sent))));
    else return false;
  end case;
end;
$$;

-- p_view/p_key/p_sent: the read this save is based on.
-- p_expect: [[kind, key, version read (text), or null if it was absent], ...]
-- p_teams: teams whose live screens should reload ('*' for all); empty for none.
create or replace function public.tracking_save(p_view text, p_key text, p_sent text[], p_expect jsonb,
  p_guard text, p_changes jsonb, p_prune boolean, p_teams text[])
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  stamp bigint;
  version bigint;
  cutoff bigint;
  h integer;
begin
  -- Zones and settings judge every reading: changing them excludes all other saves briefly.
  -- So does a large batch (the scheduler creating everyone's next check): thousands of row
  -- locks in one transaction would exceed PostgreSQL's lock table.
  if jsonb_array_length(p_changes) + jsonb_array_length(coalesce(p_expect,'[]'::jsonb)) > 400
     or exists(select 1 from jsonb_array_elements(p_changes) c where c->>0='zone' or (c->>0='config' and c->>1='settings')) then
    perform pg_advisory_xact_lock(43001, 0);
  else
    perform pg_advisory_xact_lock_shared(43001, 0);
  end if;
  -- One lock per row, always taken in the same order so two saves never wait on each other in a loop.
  -- (Saves holding the exclusive lock above need none.)
  for h in
    select distinct hashtext((x->>0)||chr(31)||(x->>1)) from (
      select c x from jsonb_array_elements(p_changes) c
      union all select e from jsonb_array_elements(coalesce(p_expect,'[]'::jsonb)) e
    ) s
    where jsonb_array_length(p_changes) + jsonb_array_length(coalesce(p_expect,'[]'::jsonb)) <= 400
    order by 1
  loop
    perform pg_advisory_xact_lock(43002, h);
  end loop;
  stamp := floor(extract(epoch from clock_timestamp())*1000);
  if p_guard is distinct from public.tracking_guard_value() then return false; end if;
  -- A row read with a version must still carry it. A row read as absent must not have appeared
  -- where the read could have seen it.
  if exists(select 1 from jsonb_array_elements(coalesce(p_expect,'[]'::jsonb)) e
    left join public.tracking_entries t on t.kind=e->>0 and t.key=e->>1
    where case when e->>2 is null
               then t.kind is not null and public.tracking_in_view(p_view, p_key, p_sent, t.kind, t.key, t.value)
               else t.seq::text is distinct from e->>2 end) then return false; end if;
  -- Only the first worker to claim a given message may contact the provider.
  if exists(select 1 from jsonb_array_elements(p_changes) c
    join public.tracking_entries t on t.kind='sent' and t.key=c->>1
    where c->>0='sent' and jsonb_array_length(c)=3) then return false; end if;
  delete from public.tracking_entries t using jsonb_array_elements(p_changes) c
    where jsonb_array_length(c)=2 and t.kind=c->>0 and t.key=c->>1;
  version := nextval('public.tracking_version');
  insert into public.tracking_entries(kind,key,value,updated,seq)
    select c->>0,c->>1,c->2,stamp,version from jsonb_array_elements(p_changes) c where jsonb_array_length(c)=3
    on conflict(kind,key) do update set value=excluded.value,updated=excluded.updated,seq=excluded.seq;
  if p_prune then
    cutoff := stamp - 86400000::bigint * coalesce((select (value->>'retention')::int
      from public.tracking_entries where kind='config' and key='settings'),30);
    delete from public.tracking_entries where (kind not in ('config','zone') and updated < cutoff)
      or (kind='check' and (value->>'due')::bigint < cutoff)
      or (kind='trail' and (value->>'captured')::bigint < stamp-604800000)
      or (kind='pair' and (value->>'expires')::bigint < stamp);
    delete from public.tracking_signal where at < stamp - 600000;
  end if;
  if coalesce(array_length(p_teams, 1), 0) > 0 then
    insert into public.tracking_signal(teams, at) values (p_teams, stamp);
  end if;
  return true;
end;
$$;

-- Live screens: the newest signal id, and the signals after p_after - 500 (signals can become
-- visible slightly out of order, so the caller remembers the ids it has already seen).
create or replace function public.tracking_changes(p_after bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with top as (select coalesce(max(id), 0) as last from public.tracking_signal)
  select jsonb_build_object('last', top.last, 'rows', coalesce((
    select jsonb_agg(jsonb_build_array(s.id, s.teams) order by s.id)
    from public.tracking_signal s where s.id > coalesce(p_after, top.last) - 500
  ), '[]'::jsonb)) from top;
$$;

revoke execute on function public.tracking_load(text,text,text[]), public.tracking_guard_value(),
  public.tracking_in_view(text,text,text[],text,text,jsonb),
  public.tracking_save(text,text,text[],jsonb,text,jsonb,boolean,text[]),
  public.tracking_changes(bigint) from public,anon,authenticated;
grant execute on function public.tracking_load(text,text,text[]), public.tracking_guard_value(),
  public.tracking_in_view(text,text,text[],text,text,jsonb),
  public.tracking_save(text,text,text[],jsonb,text,jsonb,boolean,text[]),
  public.tracking_changes(bigint) to service_role;
commit;
