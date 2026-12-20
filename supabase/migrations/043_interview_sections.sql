-- The four-section interview sheet: per-section scores and notes, plus the
-- training and availability answers. score stays the total out of 100.
alter table public.ops_interviews
  add column if not exists answers jsonb not null default '{}'::jsonb;
