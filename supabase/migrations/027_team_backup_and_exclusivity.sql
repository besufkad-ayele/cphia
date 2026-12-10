-- Primary/backup quotas on teams + assignment role on members.

alter table public.ops_teams
  add column if not exists required_count integer not null default 0 check (required_count >= 0),
  add column if not exists backup_count integer not null default 0 check (backup_count >= 0);

alter table public.ops_team_members
  add column if not exists assignment_role text not null default 'primary'
    check (assignment_role in ('primary', 'backup'));

create index if not exists idx_ops_team_members_assignment
  on public.ops_team_members (team_id, assignment_role);
