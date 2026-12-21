-- Supervisor requests to change their own operational spaces.
--
-- Captain assignments apply immediately through assign_captain (037) and its history.
-- Adding or removing volunteers or captains and editing space details are stored here
-- as requests. A super admin approves them through the existing admin team routes, so
-- every quota, exclusivity, training and dual-role rule still applies.
--
-- Prepared for review. Apply only through the super admin's migration process.
begin;

create table if not exists public.ops_team_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.ops_teams(id) on delete cascade,
  requested_by uuid not null references public.admins(id) on delete cascade,
  kind text not null check (kind in ('add_volunteers','remove_volunteer','add_captain','remove_captain','edit_space')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 16384),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  note text check (note is null or char_length(note) <= 300),
  decided_by uuid references public.admins(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null))
);
create index if not exists ops_team_requests_pending on public.ops_team_requests(created_at) where status = 'pending';
create index if not exists ops_team_requests_team on public.ops_team_requests(team_id, created_at desc);
create index if not exists ops_team_requests_by on public.ops_team_requests(requested_by, created_at desc);

alter table public.ops_team_requests enable row level security;
revoke all on public.ops_team_requests from public, anon, authenticated;
grant select, insert, update on public.ops_team_requests to service_role;

-- A decided request never changes again, so history stays trustworthy.
create or replace function public.keep_team_request_decision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'pending' then raise exception 'Request already decided'; end if;
  if new.team_id <> old.team_id or new.requested_by <> old.requested_by or new.kind <> old.kind
     or new.payload <> old.payload or new.created_at <> old.created_at then
    raise exception 'Request details cannot change';
  end if;
  return new;
end $$;
revoke all on function public.keep_team_request_decision() from public, anon, authenticated, service_role;
drop trigger if exists keep_team_request_decision on public.ops_team_requests;
create trigger keep_team_request_decision before update on public.ops_team_requests
for each row execute function public.keep_team_request_decision();

commit;
