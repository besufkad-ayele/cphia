begin;
create table if not exists public.alert_incidents(
 id uuid primary key, revision integer not null default 1, record jsonb not null, photo text check(length(photo)<=400000),
 created_at timestamptz not null default now(),
 check (record->>'id'=id::text and (record->>'revision')::integer=revision),
 check (length(record->>'reporter')>0 and not coalesce((record->>'anonymous')::boolean,false))
);
create table if not exists public.alert_settings(
 id integer primary key check(id=1), config jsonb not null
);
create table if not exists public.alert_responders(
 admin_id uuid primary key references public.admins(id) on delete cascade,
 critical_closer boolean not null default false,
 responsibility text not null check(responsibility in ('Incident manager','Medical','Security','Safeguarding'))
);
create index if not exists alert_reporters on public.alert_incidents((record->>'reporter'));
create index if not exists alert_officers on public.alert_incidents((record->>'officer'));
alter table public.alert_incidents enable row level security;
alter table public.alert_settings enable row level security;
alter table public.alert_responders enable row level security;
revoke all on public.alert_incidents,public.alert_settings,public.alert_responders from public,anon,authenticated;
grant select,insert,update on public.alert_incidents,public.alert_settings to service_role;
grant select on public.alert_responders to service_role;
-- Keep previous history unchanged. All updates append one entry.
create or replace function public.alert_history_guard() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.photo is distinct from old.photo or new.id<>old.id or new.revision<>old.revision+1
 or ((new.record->'timeline') - (-1)) is distinct from old.record->'timeline'
 or (new.record->>'reporter') is distinct from (old.record->>'reporter')
 or (new.record->>'officer') is distinct from (old.record->>'officer')
 or (new.record->>'confidential') is distinct from (old.record->>'confidential')
 then raise exception 'Invalid incident update'; end if;
 return new;
end $$;
drop trigger if exists alert_preserve on public.alert_incidents;
create trigger alert_preserve before update on public.alert_incidents for each row execute function public.alert_history_guard();
commit;
