-- Row-level commits for live tracking, so readings from different people stop colliding.
--
-- tracking_commit (035/036) rejects a batch whenever anything at all changed since it was
-- read. At 600+ volunteers sharing every 30 s, almost every batch collided and was refused.
-- tracking_write instead rejects a batch only when:
--   * a row it changes or deletes no longer holds the value it read (compare-and-set), or
--   * a row it writes was absent when read but has been written since (write counter), or
--   * any zone or the tracking settings changed (the guard), because readings are judged
--     against them.
-- The live update signal (config/board-revision and tracking_revision) is still written by
-- every change, without being compared.
--
-- tracking_read adds a 'person' view: one person's current shifts, their checks, consent,
-- sharing state, the zones and the configuration. Volunteer screens use it instead of the
-- whole board.
--
-- tracking_snapshot and tracking_commit stay unchanged, so code from before this migration
-- keeps working. The application falls back to them while this migration is not applied.
begin;

-- Every tracking_write takes the next number; a row keeps the number of its last write.
alter table public.tracking_revision add column if not exists seq bigint not null default 0;
alter table public.tracking_entries add column if not exists seq bigint not null default 0;

create index if not exists tracking_member_person
  on public.tracking_entries ((value->>'person')) where kind='member';
create index if not exists tracking_check_member
  on public.tracking_entries ((value->>'member')) where kind='check';

create or replace function public.tracking_guard()
returns text language sql stable security invoker set search_path = '' as $$
  select md5(coalesce(string_agg(kind||chr(31)||key||chr(31)||value::text, chr(30) order by kind,key),''))
  from public.tracking_entries where kind='zone' or (kind='config' and key='settings');
$$;

-- A single statement keeps the revision, the guard and the rows on the same MVCC snapshot.
create or replace function public.tracking_read(p_view text, p_key text, p_sent text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  with ids as (
    select key from public.tracking_entries
    where p_view='person' and kind='member' and value->>'person'=p_key
      and (value->>'end')::bigint >= extract(epoch from now())*1000 - 86400000
  )
  select jsonb_build_object(
    'revision', r.revision,
    'seq', r.seq,
    'guard', (select md5(coalesce(string_agg(g.kind||chr(31)||g.key||chr(31)||g.value::text, chr(30) order by g.kind,g.key),''))
              from public.tracking_entries g where g.kind='zone' or (g.kind='config' and g.key='settings')),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_array(t.kind,t.key,t.value,md5(t.value::text)))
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
          or (t.kind='member' and (t.value->>'end')::bigint >= extract(epoch from now())*1000 - 86400000)
          or (t.kind='check' and (t.value->>'due')::bigint >= extract(epoch from now())*1000 - 86400000)
        when 'person' then t.kind in ('zone','config')
          or (t.kind='sync' and t.key='at')
          or (t.kind in ('presets','seen','telegram') and t.key=p_key)
          or (t.kind in ('member','consent','previous') and t.key in (select key from ids))
          or (t.kind='check' and t.value->>'member' in (select key from ids)
              and (t.value->>'due')::bigint >= extract(epoch from now())*1000 - 86400000)
          or (t.kind='stream' and (t.key in (select key from ids)
              or t.key in (select p||ids.key from ids, unnest(array['replay:','mobile:','background:','hidden:']) p)))
        else false end
    ),'[]'::jsonb))
  from public.tracking_revision r where singleton;
$$;

-- p_expect: [[kind, key, md5 of the value read, or null if it was absent], ...]
-- p_seq: the write counter at the time of the read.
create or replace function public.tracking_write(p_expect jsonb, p_guard text, p_seq bigint, p_changes jsonb, p_prune boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  stamp bigint;
  next_seq bigint;
  cutoff bigint;
  pruned integer := 0;
begin
  -- Commits are short, so one lock keeps each compare-and-set and its writes atomic.
  select seq + 1 into strict next_seq from public.tracking_revision where singleton for update;
  stamp := floor(extract(epoch from clock_timestamp())*1000);
  if p_guard is distinct from public.tracking_guard() then return false; end if;
  -- A row read with a value must still hold it. A row read as absent must not have been
  -- written after the read; rows the view could not see were written earlier and are not
  -- compared, as before.
  if exists(select 1 from jsonb_array_elements(coalesce(p_expect,'[]'::jsonb)) e
    left join public.tracking_entries t on t.kind=e->>0 and t.key=e->>1
    where case when e->>2 is null then t.seq > p_seq
               else md5(t.value::text) is distinct from e->>2 end) then return false; end if;
  -- Only the first worker to claim a given message may contact the provider.
  if exists(select 1 from jsonb_array_elements(p_changes) c
    join public.tracking_entries t on t.kind='sent' and t.key=c->>1
    where c->>0='sent' and jsonb_array_length(c)=3) then return false; end if;
  delete from public.tracking_entries t using jsonb_array_elements(p_changes) c
    where jsonb_array_length(c)=2 and t.kind=c->>0 and t.key=c->>1;
  insert into public.tracking_entries(kind,key,value,updated,seq)
    select c->>0,c->>1,c->2,stamp,next_seq from jsonb_array_elements(p_changes) c where jsonb_array_length(c)=3
    on conflict(kind,key) do update set value=excluded.value,updated=excluded.updated,seq=excluded.seq;
  if p_prune then
    cutoff := stamp - 86400000::bigint * coalesce((select (value->>'retention')::int
      from public.tracking_entries where kind='config' and key='settings'),30);
    delete from public.tracking_entries where (kind not in ('config','zone') and updated < cutoff)
      or (kind='check' and (value->>'due')::bigint < cutoff)
      or (kind='trail' and (value->>'captured')::bigint < stamp-604800000)
      or (kind='pair' and (value->>'expires')::bigint < stamp);
    get diagnostics pruned = row_count;
  end if;
  if pruned > 0 or exists(select 1 from jsonb_array_elements(p_changes) c where c->>0 not in ('audit','sent')) then
    update public.tracking_revision set revision=gen_random_uuid(), seq=next_seq where singleton;
  else
    update public.tracking_revision set seq=next_seq where singleton;
  end if;
  return true;
end;
$$;

revoke execute on function public.tracking_guard(), public.tracking_read(text,text,text[]),
  public.tracking_write(jsonb,text,bigint,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.tracking_guard(), public.tracking_read(text,text,text[]),
  public.tracking_write(jsonb,text,bigint,jsonb,boolean) to service_role;
commit;
