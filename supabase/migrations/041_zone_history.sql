-- Permanent, append-only history of Live Tracking zone changes.
--
-- Zones stay in tracking_entries so boundaries and location checks keep committing
-- together under one revision. Each zone change already writes a 'zoneChange' entry
-- in that same commit. tracking_commit prunes those entries after the retention
-- period, so this trigger copies every new one here, inside the same transaction.
-- Nothing here changes tracking_snapshot or tracking_commit.
--
-- Prepared for review. Apply only through the super admin's migration process.
begin;

create table if not exists public.tracking_zone_history (
  id bigint generated always as identity primary key,
  change_key text not null unique,
  zone_id text not null,
  team_id text not null,
  action text not null,
  actor text not null,
  changed_at timestamptz not null,
  before jsonb,
  after jsonb,
  recorded_at timestamptz not null default now()
);
create index if not exists tracking_zone_history_zone on public.tracking_zone_history(zone_id, changed_at desc);
create index if not exists tracking_zone_history_team on public.tracking_zone_history(team_id, changed_at desc);
create index if not exists tracking_zone_history_time on public.tracking_zone_history(changed_at desc);

alter table public.tracking_zone_history enable row level security;
revoke all on public.tracking_zone_history from public, anon, authenticated, service_role;
-- The server reads history. Only the trigger below writes it.
grant select on public.tracking_zone_history to service_role;

create or replace function public.record_zone_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  zone jsonb := coalesce(new.value->'after', new.value->'before');
begin
  if new.kind <> 'zoneChange' or zone is null or zone->>'id' is null then return null; end if;
  insert into public.tracking_zone_history(change_key, zone_id, team_id, action, actor, changed_at, before, after)
  values (
    new.key,
    zone->>'id',
    coalesce(zone->>'team', ''),
    coalesce(new.value->>'action', 'Changed'),
    coalesce(new.value->>'actor', ''),
    to_timestamp(coalesce((new.value->>'at')::double precision, new.updated) / 1000.0),
    new.value->'before',
    new.value->'after'
  )
  on conflict (change_key) do nothing;
  return null;
end $$;
revoke all on function public.record_zone_change() from public, anon, authenticated, service_role;

drop trigger if exists copy_zone_change on public.tracking_entries;
create trigger copy_zone_change after insert on public.tracking_entries
for each row when (new.kind = 'zoneChange') execute function public.record_zone_change();

-- Append-only: refuse edits and deletes for every role, including the table owner's
-- ordinary statements. Removing history requires dropping this trigger deliberately.
create or replace function public.keep_zone_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Zone history is append-only';
end $$;
revoke all on function public.keep_zone_history() from public, anon, authenticated, service_role;

drop trigger if exists keep_zone_history on public.tracking_zone_history;
create trigger keep_zone_history before update or delete on public.tracking_zone_history
for each row execute function public.keep_zone_history();
drop trigger if exists keep_zone_history_truncate on public.tracking_zone_history;
create trigger keep_zone_history_truncate before truncate on public.tracking_zone_history
for each statement execute function public.keep_zone_history();

-- Backfill: copy zone changes still inside the retention window.
insert into public.tracking_zone_history(change_key, zone_id, team_id, action, actor, changed_at, before, after)
select e.key,
  coalesce(e.value->'after', e.value->'before')->>'id',
  coalesce(coalesce(e.value->'after', e.value->'before')->>'team', ''),
  coalesce(e.value->>'action', 'Changed'),
  coalesce(e.value->>'actor', ''),
  to_timestamp(coalesce((e.value->>'at')::double precision, e.updated) / 1000.0),
  e.value->'before', e.value->'after'
from public.tracking_entries e
where e.kind = 'zoneChange' and coalesce(e.value->'after', e.value->'before')->>'id' is not null
on conflict (change_key) do nothing;

commit;
