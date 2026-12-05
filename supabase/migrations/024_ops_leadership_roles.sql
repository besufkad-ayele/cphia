-- Operational space leadership: supervisor, co-supervisor, zone captain, co-zone captain.
-- Zone captains become desk logins scoped to their assigned teams.

alter table public.ops_teams
  add column if not exists co_supervisor_admin_id uuid references public.admins(id) on delete set null;

create table if not exists public.ops_team_leads (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.ops_teams(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  role text not null check (role in ('zone_captain', 'co_zone_captain')),
  created_at timestamptz not null default now(),
  unique (team_id, admin_id)
);

create index if not exists idx_ops_team_leads_team on public.ops_team_leads (team_id);
create index if not exists idx_ops_team_leads_admin on public.ops_team_leads (admin_id);
create index if not exists idx_ops_teams_co_supervisor on public.ops_teams (co_supervisor_admin_id);

alter table public.ops_team_leads enable row level security;
revoke all on public.ops_team_leads from anon, authenticated;

-- Roster is volunteers only; leadership is admin accounts on the team.
update public.ops_team_members
set role = 'member'
where role = 'zone_captain';

do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'ops_team_members_role_check'
  ) then
    alter table public.ops_team_members drop constraint ops_team_members_role_check;
  end if;
  alter table public.ops_team_members
    add constraint ops_team_members_role_check check (role in ('member'));
end
$$;

-- Desk login roles for floor leadership.
insert into public.ops_roles (key, name, description, permissions, is_system) values
  (
    'supervisor',
    'Floor supervisor',
    'Marks and submits attendance for ops shifts on teams they supervise. Assign them as supervisor on an operational space.',
    array[
      'dashboard',
      'dashboard.metrics',
      'dashboard.floor',
      'teams',
      'teams.view',
      'attendance',
      'attendance.view',
      'attendance.mark',
      'attendance.submit',
      'shifts',
      'shifts.view',
      'floor',
      'floor.view',
      'floor.teams'
    ],
    false
  ),
  (
    'co_supervisor',
    'Floor co-supervisor',
    'Same access as a supervisor for teams where they are assigned as co-supervisor. Can mark and submit attendance.',
    array[
      'dashboard',
      'dashboard.metrics',
      'dashboard.floor',
      'teams',
      'teams.view',
      'attendance',
      'attendance.view',
      'attendance.mark',
      'attendance.submit',
      'shifts',
      'shifts.view',
      'floor',
      'floor.view',
      'floor.teams'
    ],
    false
  ),
  (
    'zone_captain',
    'Zone captain',
    'Takes attendance on ops shifts for operational spaces they are assigned to. Cannot submit sheets — supervisors submit for admin review.',
    array[
      'dashboard',
      'dashboard.metrics',
      'dashboard.floor',
      'teams',
      'teams.view',
      'attendance',
      'attendance.view',
      'attendance.mark',
      'shifts',
      'shifts.view',
      'floor',
      'floor.view',
      'floor.teams'
    ],
    false
  ),
  (
    'co_zone_captain',
    'Co-zone captain',
    'Same access as a zone captain for teams where they are assigned. Marks attendance only; supervisors submit for review.',
    array[
      'dashboard',
      'dashboard.metrics',
      'dashboard.floor',
      'teams',
      'teams.view',
      'attendance',
      'attendance.view',
      'attendance.mark',
      'shifts',
      'shifts.view',
      'floor',
      'floor.view',
      'floor.teams'
    ],
    false
  )
on conflict (key) do update
set
  name = excluded.name,
  description = excluded.description,
  permissions = excluded.permissions,
  is_system = excluded.is_system;
