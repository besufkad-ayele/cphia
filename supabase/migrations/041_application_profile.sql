-- What interviews, grouping and scheduling need from an applicant: availability,
-- ranked role preferences, experience, skills, accessibility needs, uniform size,
-- motivation and consents. One jsonb, so the form can grow without a migration
-- per question; its shape is checked by applicationSchema in
-- packages/shared/src/schemas/application.ts.

alter table public.registrations
  add column if not exists application jsonb not null default '{}'::jsonb;

-- Same as 026, plus saving payload.application.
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
        ureport_registered, ureport_screenshot_path, cohort, application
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
        v_cohort_code,
        coalesce(payload->'application', '{}'::jsonb)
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
