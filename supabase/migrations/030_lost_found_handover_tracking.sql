alter table public.ops_lost_found_reports
  add column if not exists reference_code text;

update public.ops_lost_found_reports
set reference_code = 'LF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
where reference_code is null;

alter table public.ops_lost_found_reports
  alter column reference_code set default
    ('LF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  alter column reference_code set not null;

create unique index if not exists idx_ops_lost_found_reports_reference_code
  on public.ops_lost_found_reports (reference_code);

create table if not exists public.ops_lost_found_handovers (
  report_id uuid primary key
    references public.ops_lost_found_reports(id) on delete restrict,
  participant_badge_id text not null
    check (length(btrim(participant_badge_id)) between 2 and 80),
  participant_name text,
  returned_by uuid references public.admins(id) on delete set null,
  returned_at timestamptz not null default now(),
  handover_note text not null default ''
    check (length(handover_note) <= 1000)
);

create index if not exists idx_ops_lost_found_handovers_badge
  on public.ops_lost_found_handovers (participant_badge_id);

alter table public.ops_lost_found_handovers enable row level security;
revoke all on public.ops_lost_found_handovers from public, anon, authenticated, service_role;
grant select on public.ops_lost_found_handovers to service_role;

create or replace function public.record_lost_found_handover(
  p_report_id uuid,
  p_admin_id uuid,
  p_participant_badge_id text,
  p_participant_name text default '',
  p_handover_note text default '',
  p_badge_verified boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_type text;
  target_status text;
begin
  if length(btrim(coalesce(p_participant_badge_id, ''))) < 2
    or length(btrim(coalesce(p_participant_badge_id, ''))) > 80
    or p_badge_verified is distinct from true then
    raise exception using errcode = '22023', message = 'INVALID_HANDOVER_DETAILS';
  end if;

  select report_type, status
    into target_type, target_status
    from public.ops_lost_found_reports
    where id = p_report_id
    for update;

  if not found
    or target_type <> 'found'
    or target_status not in ('open', 'under_review', 'matched') then
    raise exception using errcode = 'P0002', message = 'ITEM_UNAVAILABLE';
  end if;

  insert into public.ops_lost_found_handovers (
    report_id,
    participant_badge_id,
    participant_name,
    returned_by,
    handover_note
  ) values (
    p_report_id,
    btrim(p_participant_badge_id),
    nullif(left(btrim(coalesce(p_participant_name, '')), 160), ''),
    p_admin_id,
    left(btrim(coalesce(p_handover_note, '')), 1000)
  );

  update public.ops_lost_found_reports
    set status = 'returned',
        updated_at = now()
    where id = p_report_id;

  return p_report_id;
end;
$$;

revoke all on function public.record_lost_found_handover(uuid, uuid, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.record_lost_found_handover(uuid, uuid, text, text, text, boolean)
  to service_role;

create or replace function public.prevent_lost_found_handover_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception using errcode = '55000', message = 'LOST_FOUND_HANDOVER_IS_IMMUTABLE';
end;
$$;

create trigger ops_lost_found_handovers_immutable
before update or delete on public.ops_lost_found_handovers
for each row execute function public.prevent_lost_found_handover_changes();
