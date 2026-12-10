-- Portal forms gate, check-in locations, hours, shift notes, broadcasts.

alter table public.ops_forms
  add column if not exists required_for_portal boolean not null default false;

create table if not exists public.ops_checkin_locations (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  shift_id uuid references public.ops_shifts(id) on delete set null,
  team_id uuid references public.ops_teams(id) on delete set null,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  source text not null default 'volunteer' check (source in ('volunteer', 'request')),
  recorded_at timestamptz not null default now()
);

create index if not exists idx_ops_checkin_locations_reg
  on public.ops_checkin_locations (registration_id, recorded_at desc);
create index if not exists idx_ops_checkin_locations_shift
  on public.ops_checkin_locations (shift_id, recorded_at desc);

alter table public.registrations
  add column if not exists location_request_at timestamptz;

create table if not exists public.ops_shift_hours (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.ops_shifts(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete cascade,
  minutes integer not null check (minutes >= 0),
  source text not null check (source in ('scheduled', 'adjusted')),
  note text not null default '',
  unique (shift_id, registration_id)
);

create table if not exists public.ops_shift_notes (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.ops_shifts(id) on delete cascade,
  kind text not null check (kind in ('note', 'incident', 'handover')),
  body text not null,
  created_by uuid references public.admins(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ops_shift_notes_shift on public.ops_shift_notes (shift_id, created_at desc);

create table if not exists public.ops_broadcasts (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid references public.ops_cohorts(id) on delete set null,
  shift_id uuid references public.ops_shifts(id) on delete set null,
  channel text not null check (channel in ('email', 'sms')),
  subject text not null default '',
  body text not null,
  created_by uuid references public.admins(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.ops_broadcast_recipients (
  id uuid primary key default gen_random_uuid(),
  broadcast_id uuid not null references public.ops_broadcasts(id) on delete cascade,
  registration_id uuid references public.registrations(id) on delete set null,
  destination text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  error text not null default ''
);

create index if not exists idx_ops_broadcast_recipients_broadcast
  on public.ops_broadcast_recipients (broadcast_id);
