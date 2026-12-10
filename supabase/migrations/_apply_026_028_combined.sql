-- Multi-cohort membership + per-cohort registration gate + pool-aware register/enroll.

alter table public.ops_cohorts
  add column if not exists registration_open boolean not null default false;

-- Only CPHIA-26 open by default (matches prior global-open behaviour for the live cohort).
update public.ops_cohorts
set registration_open = true
where code = 'CPHIA-26';

create table if not exists public.ops_cohort_members (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  cohort_id uuid not null references public.ops_cohorts(id) on delete cascade,
  status text not null default 'recruited'
    check (status in ('recruited', 'approved', 'backup', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  unique (registration_id, cohort_id)
);

create index if not exists idx_ops_cohort_members_cohort on public.ops_cohort_members (cohort_id);
create index if not exists idx_ops_cohort_members_registration on public.ops_cohort_members (registration_id);

-- Backfill membership from registrations.cohort text code.
insert into public.ops_cohort_members (registration_id, cohort_id, status)
select r.id, c.id,
  case
    when r.review_status = 'approved' then 'approved'
    when r.review_status in ('flagged', 'review') then 'recruited'
    else 'recruited'
  end
from public.registrations r
join public.ops_cohorts c on c.code = coalesce(nullif(r.cohort, ''), 'CPHIA-26')
on conflict (registration_id, cohort_id) do nothing;

create or replace function public.normalize_phone_digits(raw text)
returns text
language sql
immutable
as $$
  select regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g');
$$;

create or replace function public.find_pool_match(p_email text, p_phone text)
returns table (
  id uuid,
  registration_id text,
  first_name text,
  last_name text,
  email text,
  phone text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select r.id, r.registration_id, r.first_name, r.last_name, r.email, r.phone
  from public.registrations r
  where (
    (p_email is not null and length(trim(p_email)) > 0 and lower(r.email) = lower(trim(p_email)))
    or (
      p_phone is not null
      and length(public.normalize_phone_digits(p_phone)) >= 9
      and public.normalize_phone_digits(r.phone) = public.normalize_phone_digits(p_phone)
    )
  )
  order by r.created_at asc
  limit 1;
end;
$$;

create or replace function public.enroll_volunteer_in_cohort(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cohort_code text;
  v_cohort_id uuid;
  v_reg_uuid uuid;
  v_public_id text;
  v_email text;
  v_phone text;
  v_match record;
  v_member_id uuid;
begin
  if payload is null then
    return jsonb_build_object('error', 'INVALID_INPUT');
  end if;

  v_cohort_code := coalesce(nullif(trim(payload->>'cohort'), ''), 'CPHIA-26');
  v_public_id := nullif(trim(payload->>'registration_id'), '');
  v_email := lower(trim(coalesce(payload->>'email', '')));
  v_phone := coalesce(payload->>'phone', '');

  select c.id into v_cohort_id from public.ops_cohorts c where c.code = v_cohort_code;
  if v_cohort_id is null then
    return jsonb_build_object('error', 'UNKNOWN_COHORT');
  end if;

  if not exists (
    select 1 from public.ops_cohorts c where c.id = v_cohort_id and c.registration_open = true
  ) then
    return jsonb_build_object('error', 'REGISTRATION_CLOSED');
  end if;

  if v_public_id is null or v_email = '' or v_phone = '' then
    return jsonb_build_object('error', 'INVALID_INPUT');
  end if;

  select r.id, r.registration_id, r.first_name, r.last_name, r.email, r.phone
  into v_match
  from public.registrations r
  where r.registration_id = v_public_id
    and lower(r.email) = v_email
    and public.normalize_phone_digits(r.phone) = public.normalize_phone_digits(v_phone)
  limit 1;

  if v_match.id is null then
    return jsonb_build_object('error', 'IDENTITY_MISMATCH');
  end if;

  v_reg_uuid := v_match.id;

  if exists (
    select 1 from public.ops_cohort_members m
    where m.registration_id = v_reg_uuid and m.cohort_id = v_cohort_id
  ) then
    return jsonb_build_object(
      'error', 'ALREADY_ENROLLED',
      'registrationId', v_match.registration_id,
      'id', v_reg_uuid
    );
  end if;

  insert into public.ops_cohort_members (registration_id, cohort_id, status)
  values (v_reg_uuid, v_cohort_id, 'recruited')
  returning id into v_member_id;

  update public.registrations
  set cohort = v_cohort_code
  where id = v_reg_uuid;

  return jsonb_build_object(
    'registrationId', v_match.registration_id,
    'id', v_reg_uuid,
    'memberId', v_member_id,
    'enrolled', true,
    'cohort', v_cohort_code
  );
end;
$$;

create or replace function public.register_volunteer(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_registration_id text;
  v_id uuid;
  v_device_token_hash text;
  v_device_fingerprint_hash text;
  v_fan text;
  v_lang jsonb;
  v_health text[];
  v_roles text[];
  v_attempt int;
  v_cohort_code text;
  v_cohort_id uuid;
  v_pool record;
  v_id_prefix text;
begin
  if payload is null then
    raise exception 'empty payload';
  end if;

  v_device_token_hash := nullif(payload->>'device_token_hash', '');
  v_device_fingerprint_hash := nullif(payload->>'device_fingerprint_hash', '');
  v_fan := regexp_replace(coalesce(payload->>'fan_number', ''), '\s', '', 'g');
  v_cohort_code := coalesce(nullif(trim(payload->>'cohort'), ''), 'CPHIA-26');

  select c.id into v_cohort_id from public.ops_cohorts c where c.code = v_cohort_code;
  if v_cohort_id is null then
    return jsonb_build_object('error', 'UNKNOWN_COHORT');
  end if;

  if not exists (
    select 1 from public.ops_cohorts c where c.id = v_cohort_id and c.registration_open = true
  ) then
    return jsonb_build_object('error', 'REGISTRATION_CLOSED');
  end if;

  if v_fan is null or length(v_fan) <> 16 or v_fan !~ '^[0-9]+$' then
    return jsonb_build_object('error', 'INVALID_FAN');
  end if;

  -- Pool match on email or phone: enroll path, do not create a second person.
  select * into v_pool
  from public.find_pool_match(payload->>'email', payload->>'phone');

  if v_pool.id is not null then
    if exists (
      select 1 from public.ops_cohort_members m
      where m.registration_id = v_pool.id and m.cohort_id = v_cohort_id
    ) then
      return jsonb_build_object(
        'error', 'ALREADY_ENROLLED',
        'registrationId', v_pool.registration_id,
        'id', v_pool.id
      );
    end if;

    return jsonb_build_object(
      'error', 'EXISTING_POOL',
      'id', v_pool.id,
      'registrationId', v_pool.registration_id,
      'firstName', v_pool.first_name,
      'lastName', v_pool.last_name,
      'email', v_pool.email,
      'phone', v_pool.phone,
      'cohort', v_cohort_code
    );
  end if;

  -- FAN already used by someone else (no email/phone match) — hard duplicate.
  if exists (select 1 from public.registrations where fan_number = v_fan) then
    return jsonb_build_object('error', 'DUPLICATE_FAN');
  end if;

  if v_device_token_hash is not null and exists (
    select 1 from public.registrations where device_token_hash = v_device_token_hash
  ) then
    return jsonb_build_object('error', 'DUPLICATE_DEVICE');
  end if;

  select coalesce(array_agg(value), '{}'::text[])
    into v_health
  from jsonb_array_elements_text(coalesce(payload->'health_subsectors', '[]'::jsonb)) as value;

  select coalesce(array_agg(value), '{}'::text[])
    into v_roles
  from jsonb_array_elements_text(coalesce(payload->'role_subsectors', '[]'::jsonb)) as value;

  v_id_prefix := v_cohort_code;

  for v_attempt in 1..30 loop
    v_registration_id := v_id_prefix || '-' || lpad((floor(random() * 1000000))::int::text, 6, '0');

    begin
      insert into public.registrations (
        registration_id, first_name, middle_name, last_name, full_name_amharic, sex, age, nationality,
        fan_number, second_id_type, second_id_number, photo_path, fan_photo_path, fan_photo_back_path, second_id_photo_path,
        phone, secondary_phone, phone_is_whatsapp,
        whatsapp_number, no_whatsapp, email, residence_region, residence_detail, profession, education_level,
        emergency_name, emergency_phone, emergency_relationship, sector, health_subsectors, role_subsectors, ui_language,
        idempotency_key, device_token_hash, device_fingerprint_hash, device_flag, email_status, review_status,
        bank_name, bank_account_name, bank_account_number, bank_account_other_owner, bank_owner_id_photo_path,
        ureport_registered, ureport_screenshot_path, cohort
      ) values (
        v_registration_id,
        payload->>'first_name',
        payload->>'middle_name',
        payload->>'last_name',
        coalesce(nullif(payload->>'full_name_amharic', ''), concat_ws(' ', payload->>'first_name', payload->>'last_name')),
        payload->>'sex',
        (payload->>'age')::int,
        coalesce(payload->>'nationality', 'Ethiopian'),
        v_fan,
        payload->>'second_id_type',
        payload->>'second_id_number',
        payload->>'photo_path',
        payload->>'fan_photo_path',
        payload->>'fan_photo_back_path',
        payload->>'second_id_photo_path',
        payload->>'phone',
        nullif(payload->>'secondary_phone', ''),
        coalesce((payload->>'phone_is_whatsapp')::boolean, true),
        payload->>'whatsapp_number',
        coalesce((payload->>'no_whatsapp')::boolean, false),
        lower(payload->>'email'),
        payload->>'residence_region',
        payload->>'residence_detail',
        payload->>'profession',
        payload->>'education_level',
        payload->>'emergency_name',
        payload->>'emergency_phone',
        payload->>'emergency_relationship',
        payload->>'sector',
        coalesce(v_health, '{}'::text[]),
        coalesce(v_roles, '{}'::text[]),
        coalesce(payload->>'ui_language', 'en'),
        (payload->>'idempotency_key')::uuid,
        v_device_token_hash,
        v_device_fingerprint_hash,
        case when v_device_fingerprint_hash is not null then 'possible_duplicate' else 'none' end,
        'pending',
        'pending',
        payload->>'bank_name',
        payload->>'bank_account_name',
        payload->>'bank_account_number',
        coalesce((payload->>'bank_account_other_owner')::boolean, false),
        payload->>'bank_owner_id_photo_path',
        coalesce((payload->>'ureport_registered')::boolean, false),
        payload->>'ureport_screenshot_path',
        v_cohort_code
      ) returning id into v_id;
      exit;
    exception
      when unique_violation then
        if exists (select 1 from public.registrations where registration_id = v_registration_id) then
          continue;
        elsif exists (select 1 from public.registrations where lower(email) = lower(payload->>'email')) then
          return jsonb_build_object('error', 'DUPLICATE_EMAIL');
        elsif exists (select 1 from public.registrations where fan_number = v_fan) then
          return jsonb_build_object('error', 'DUPLICATE_FAN');
        elsif v_device_token_hash is not null and exists (select 1 from public.registrations where device_token_hash = v_device_token_hash) then
          return jsonb_build_object('error', 'DUPLICATE_DEVICE');
        else
          return jsonb_build_object('error', 'DUPLICATE');
        end if;
    end;
  end loop;

  if v_id is null then
    return jsonb_build_object('error', 'REGISTRATION_FAILED');
  end if;

  for v_lang in select * from jsonb_array_elements(coalesce(payload->'languages', '[]'::jsonb))
  loop
    insert into public.registration_languages (registration_id, language_group, language, proficiency)
    values (v_id, v_lang->>'group', v_lang->>'language', v_lang->>'proficiency');
  end loop;

  insert into public.ops_cohort_members (registration_id, cohort_id, status)
  values (v_id, v_cohort_id, 'recruited')
  on conflict (registration_id, cohort_id) do nothing;

  return jsonb_build_object('registrationId', v_registration_id, 'id', v_id, 'cohort', v_cohort_code);
end;
$$;
-- Primary/backup quotas on teams + assignment role on members.

alter table public.ops_teams
  add column if not exists required_count integer not null default 0 check (required_count >= 0),
  add column if not exists backup_count integer not null default 0 check (backup_count >= 0);

alter table public.ops_team_members
  add column if not exists assignment_role text not null default 'primary'
    check (assignment_role in ('primary', 'backup'));

create index if not exists idx_ops_team_members_assignment
  on public.ops_team_members (team_id, assignment_role);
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
