-- Interviews: one per registration. An admin assigns it to an interviewer (by hand
-- or spread evenly), or an interviewer picks it up through search. The interviewer
-- scores out of 100 and writes what they saw.

create table if not exists public.ops_interviews (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  interviewer_id uuid references public.admins(id) on delete set null,
  assigned_by uuid references public.admins(id) on delete set null,
  assigned_at timestamptz,
  status text not null default 'assigned' check (status in ('assigned', 'done')),
  score int check (score between 0 and 100),
  notes text not null default '' check (char_length(notes) <= 4000),
  interviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'done' or score is not null)
);

create index if not exists ops_interviews_interviewer_idx on public.ops_interviews (interviewer_id, status);

alter table public.ops_interviews enable row level security;

-- Supervisors conduct interviews by default; admins get assignment from the Roles page.
-- Accounts keep their own copy of a role's permissions, so update both.
update public.ops_roles
set permissions = array(select distinct unnest(permissions || array['interviews', 'interviews.conduct']))
where key in ('supervisor', 'co_supervisor');

update public.admins
set permissions = array(select distinct unnest(permissions || array['interviews', 'interviews.conduct']))
where role_key in ('supervisor', 'co_supervisor');
