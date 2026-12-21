-- Apply after 046. A chain drill tests the real chain of command before the event:
-- volunteers tap "I'm here", captains acknowledge, and unanswered check-ins climb to the
-- supervisor and then to admins. Drills never touch alert_incidents, so incident reports,
-- counts and exports are unchanged. Results are a coverage check, not a personal score.
begin;
create table if not exists public.chain_drills (
  id uuid primary key default gen_random_uuid(),
  event uuid not null references public.ops_cohorts(id),
  teams uuid[] not null default '{}',
  started_by uuid references public.admins(id) on delete set null,
  started_name text not null,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  ended_at timestamptz,
  check (ends_at > started_at)
);
-- One row per volunteer per team, with the chain as it stood when the drill started.
create table if not exists public.chain_drill_links (
  drill_id uuid not null references public.chain_drills(id) on delete cascade,
  team_id uuid not null,
  volunteer uuid not null,
  captain uuid,
  supervisors uuid[] not null default '{}',
  checked_in_at timestamptz,
  captain_at timestamptz,
  supervisor_at timestamptz,
  supervisor_called_at timestamptz,
  admins_called_at timestamptz,
  primary key (drill_id, team_id, volunteer)
);
create index if not exists chain_drill_volunteer on public.chain_drill_links (volunteer, drill_id);
create index if not exists chain_drill_captain on public.chain_drill_links (captain, drill_id) where captain is not null;
create index if not exists chain_drill_supervisors on public.chain_drill_links using gin (supervisors);
create index if not exists chain_drill_open on public.chain_drills (ends_at) where ended_at is null;

alter table public.chain_drills enable row level security;
alter table public.chain_drill_links enable row level security;
revoke all on public.chain_drills, public.chain_drill_links from public, anon, authenticated;
grant select, insert, update, delete on public.chain_drills, public.chain_drill_links to service_role;
commit;
