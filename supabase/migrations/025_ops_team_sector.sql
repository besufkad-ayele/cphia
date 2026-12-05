-- Dedicated sector / subsector on each operational space.

alter table public.ops_teams
  add column if not exists sector text not null default '',
  add column if not exists subsector text not null default '';

create index if not exists idx_ops_teams_sector on public.ops_teams (sector);
create index if not exists idx_ops_teams_subsector on public.ops_teams (subsector);
