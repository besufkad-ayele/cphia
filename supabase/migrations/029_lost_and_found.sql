alter table public.ops_teams
  add column if not exists is_lost_and_found boolean not null default false;

create unique index if not exists idx_ops_teams_lost_found_cohort
  on public.ops_teams (cohort_id)
  where is_lost_and_found and status = 'active';

create table if not exists public.ops_lost_found_reports (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.ops_cohorts(id) on delete cascade,
  team_id uuid not null references public.ops_teams(id) on delete restrict,
  report_type text not null check (report_type in ('lost', 'found')),
  item_category text not null,
  description text not null,
  location text not null,
  occurred_on date not null,
  photo_path text,
  check (report_type <> 'found' or photo_path is not null),
  status text not null default 'open'
    check (status in ('open', 'under_review', 'matched', 'returned', 'closed')),
  reporter_name text not null,
  reporter_registration_id uuid references public.registrations(id) on delete set null,
  reporter_admin_id uuid references public.admins(id) on delete set null,
  participant_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ops_lost_found_reports_team_status
  on public.ops_lost_found_reports (team_id, status, created_at desc);
create index if not exists idx_ops_lost_found_reports_cohort_type
  on public.ops_lost_found_reports (cohort_id, report_type, status, occurred_on desc);
create index if not exists idx_ops_lost_found_reports_reporter_registration
  on public.ops_lost_found_reports (reporter_registration_id, created_at desc);
create index if not exists idx_ops_lost_found_reports_reporter_admin
  on public.ops_lost_found_reports (reporter_admin_id, created_at desc);

alter table public.ops_lost_found_reports enable row level security;
revoke all on public.ops_lost_found_reports from anon, authenticated;
