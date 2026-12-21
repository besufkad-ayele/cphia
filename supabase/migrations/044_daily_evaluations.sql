-- Daily evaluation: whoever takes a shift's attendance rates each person who was
-- present or late, four quick 1 to 4 ratings plus an optional note. One per person
-- per shift. Points (attendance plus these ratings) are worked out from this and
-- ops_attendance, so nothing else is stored.

create table if not exists public.ops_evaluations (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.ops_shifts(id) on delete cascade,
  registration_id uuid not null references public.registrations(id) on delete cascade,
  evaluator_id uuid references public.admins(id) on delete set null,
  punctual smallint not null check (punctual between 1 and 4),
  tasks smallint not null check (tasks between 1 and 4),
  teamwork smallint not null check (teamwork between 1 and 4),
  guests smallint not null check (guests between 1 and 4),
  note text not null default '' check (char_length(note) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shift_id, registration_id)
);

create index if not exists ops_evaluations_person_idx on public.ops_evaluations (registration_id);

alter table public.ops_evaluations enable row level security;
