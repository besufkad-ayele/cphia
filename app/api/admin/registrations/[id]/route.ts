import { canVolunteerManage, canVolunteerUpdate, hasFeature } from '@/app/lib/admin/permissions';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { requireFeature } from '@/app/lib/admin/guard';
import { unauthorized, verifyAdminSession } from '@/app/lib/admin/session';
import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { deriveAdminStatus, isAdminStatus } from '@/app/lib/admin/status';
import { parseReviewComments } from '@/app/lib/admin/types';
import {
  extensionForMime,
  signVolunteerPhotoUrls,
  uploadVolunteerPhoto,
  validRegistrationUpload,
} from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

const UPDATABLE = [
  'registration_id',
  'cohort',
  'first_name',
  'middle_name',
  'last_name',
  'full_name_amharic',
  'sex',
  'age',
  'nationality',
  'fan_number',
  'second_id_type',
  'second_id_number',
  'phone',
  'secondary_phone',
  'whatsapp_number',
  'phone_is_whatsapp',
  'no_whatsapp',
  'email',
  'residence_region',
  'residence_detail',
  'profession',
  'education_level',
  'emergency_name',
  'emergency_phone',
  'emergency_relationship',
  'sector',
  'health_subsectors',
  'role_subsectors',
  'bank_name',
  'bank_account_name',
  'bank_account_number',
  'bank_account_other_owner',
  'ureport_registered',
  'review_status',
  'ui_language',
] as const;

const PHOTO_FIELDS = [
  { formKey: 'photo', column: 'photo_path', suffix: '', imagesOnly: false },
  { formKey: 'fanPhoto', column: 'fan_photo_path', suffix: '-fan', imagesOnly: false },
  { formKey: 'fanPhotoBack', column: 'fan_photo_back_path', suffix: '-fan-back', imagesOnly: false },
  { formKey: 'secondIdPhoto', column: 'second_id_photo_path', suffix: '-second-id', imagesOnly: false },
  { formKey: 'bankOwnerIdPhoto', column: 'bank_owner_id_photo_path', suffix: '-bank-owner', imagesOnly: false },
  { formKey: 'ureportScreenshot', column: 'ureport_screenshot_path', suffix: '-ureport', imagesOnly: false },
] as const;

const BOOLEAN_FIELDS = new Set([
  'phone_is_whatsapp',
  'no_whatsapp',
  'bank_account_other_owner',
  'ureport_registered',
]);

function parseBoolean(value: unknown) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value === 'true' || value === '1' || value === 'Yes') return true;
    if (value === 'false' || value === '0' || value === 'No') return false;
  }
  return null;
}

function parseLanguages(raw: unknown) {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const row = item as Record<string, unknown>;
        const language = String(row.language ?? '').trim();
        if (!language) return null;
        return {
          language_group: String(row.language_group ?? row.group ?? 'other'),
          language,
          proficiency: String(row.proficiency ?? 'Basic'),
        };
      })
      .filter(Boolean) as Array<{ language_group: string; language: string; proficiency: string }>;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      return parseLanguages(JSON.parse(trimmed));
    } catch {
      return trimmed
        .split(/\n|,/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const match = part.match(/^(.+?)\s*\((.+)\)\s*$/);
          if (match) {
            return { language_group: 'other', language: match[1].trim(), proficiency: match[2].trim() };
          }
          return { language_group: 'other', language: part, proficiency: 'Basic' };
        });
    }
  }
  return null;
}

async function parseBody(request: NextRequest) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const body: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) {
      if (typeof value === 'string') body[key] = value;
      else body[key] = value;
    }
    return { body, form };
  }
  const body = await request.json().catch(() => ({}));
  return { body: body as Record<string, unknown>, form: null as FormData | null };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await verifyAdminSession(request, true);
  if (!session) return unauthorized();

  const isLead = isTeamScopedLead(session);
  const canVolunteers = !isLead && hasFeature(session, 'volunteers');
  const canAttendance = hasFeature(session, 'attendance');
  if (!canVolunteers && !canAttendance) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const view = request.nextUrl.searchParams.get('view');
  if (!canVolunteers && !isLead && view !== 'identity') {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const { id } = await params;
  const supabase = getSupabaseAdmin();

  if (isLead) {
    const { data: scoped, error: scopedError } = await supabase
      .from('leadership_scope')
      .select('registration_id')
      .eq('admin_id', session.id)
      .eq('registration_id', id)
      .limit(1)
      .maybeSingle();
    if (scopedError) {
      console.error('admin_registration_scope_error', scopedError);
      return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
    }
    if (!scoped) {
      return NextResponse.json({ error: 'FORBIDDEN', message: 'Volunteer is not in your assigned roster.' }, { status: 403 });
    }
  }

  const { data, error } = await supabase
    .from('registrations')
    .select('*, registration_languages(language_group, language, proficiency)')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('admin_registration_detail_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const cohortCode = data.cohort || 'CPHIA-26';
  const fanBackPath =
    (data as { fan_photo_back_path?: string | null }).fan_photo_back_path ?? null;

  const mediaUrls = await signVolunteerPhotoUrls({
    photoUrl: data.photo_path,
    ureportUrl: data.ureport_screenshot_path,
    fanPhotoUrl: data.fan_photo_path,
    fanPhotoBackUrl: fanBackPath,
    secondIdPhotoUrl: data.second_id_photo_path,
    bankOwnerIdPhotoUrl: data.bank_owner_id_photo_path,
  });

  let assignment: {
    teamName?: string;
    cohortCode?: string;
    supervisorName?: string;
    captainName?: string;
  } | null = null;
  try {
    const { data: teamMember } = await supabase
      .from('ops_team_members')
      .select('team_id, captain_lead_id, cover_lead_id, cover_until, ops_teams!inner(name, status, supervisor_admin_id, ops_cohorts(code))')
      .eq('registration_id', id)
      .limit(1)
      .maybeSingle();
    if (teamMember) {
      const team = Array.isArray(teamMember.ops_teams) ? teamMember.ops_teams[0] : teamMember.ops_teams;
      const cohort = team && (Array.isArray(team.ops_cohorts) ? team.ops_cohorts[0] : team.ops_cohorts);
      const effectiveLeadId =
        teamMember.cover_lead_id && teamMember.cover_until && Date.parse(teamMember.cover_until) > Date.now()
          ? teamMember.cover_lead_id
          : teamMember.captain_lead_id;
      const [supRes, capRes] = await Promise.all([
        team?.supervisor_admin_id
          ? supabase.from('admins').select('full_name, email').eq('id', team.supervisor_admin_id).maybeSingle()
          : Promise.resolve({ data: null }),
        effectiveLeadId
          ? supabase.from('ops_team_leads').select('admins(full_name, email)').eq('id', effectiveLeadId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const capAdmin = capRes.data
        ? (Array.isArray(capRes.data.admins) ? capRes.data.admins[0] : capRes.data.admins)
        : null;
      assignment = {
        teamName: team?.name || undefined,
        cohortCode: cohort?.code || cohortCode,
        supervisorName: supRes.data?.full_name || supRes.data?.email || undefined,
        captainName: capAdmin?.full_name || capAdmin?.email || undefined,
      };
    }
  } catch {
    // Non-fatal: still render ID card if assignment lookup fails.
  }

  if (view === 'identity' || isLead) {
    return NextResponse.json({
      id: data.id,
      registration_id: data.registration_id,
      first_name: data.first_name,
      middle_name: data.middle_name,
      last_name: data.last_name,
      full_name_amharic: data.full_name_amharic,
      sex: data.sex,
      age: data.age,
      fan_number: data.fan_number,
      phone: isLead ? undefined : data.phone,
      secondary_phone: isLead ? undefined : data.secondary_phone,
      email: isLead ? undefined : data.email,
      sector: data.sector,
      health_subsectors: data.health_subsectors,
      role_subsectors: data.role_subsectors,
      residence_region: data.residence_region,
      residence_detail: data.residence_detail,
      profession: data.profession,
      nationality: data.nationality,
      registration_languages: data.registration_languages,
      assignment,
      photoUrl: mediaUrls.photoUrl,
      fanPhotoUrl: mediaUrls.fanPhotoUrl,
    });
  }

  const cohortResult = await supabase
    .from('ops_cohorts')
    .select('id, name, code, venue, starts_on, ends_on, description, status, capacity')
    .eq('code', cohortCode)
    .maybeSingle();
  const cohortRow = cohortResult.error ? null : cohortResult.data;

  return NextResponse.json({
    ...data,
    status: deriveAdminStatus(data.review_status, data.email_status, data.device_flag),
    photoUrl: mediaUrls.photoUrl,
    ureportUrl: mediaUrls.ureportUrl,
    fanPhotoUrl: mediaUrls.fanPhotoUrl,
    fanPhotoBackUrl: mediaUrls.fanPhotoBackUrl,
    secondIdPhotoUrl: mediaUrls.secondIdPhotoUrl,
    bankOwnerIdPhotoUrl: mediaUrls.bankOwnerIdPhotoUrl,
    cohortDetail: cohortRow
      ? {
          id: cohortRow.id,
          name: cohortRow.name,
          code: cohortRow.code,
          venue: cohortRow.venue,
          startsOn: cohortRow.starts_on,
          endsOn: cohortRow.ends_on,
          description: cohortRow.description,
          status: cohortRow.status,
          capacity: cohortRow.capacity,
        }
      : {
          id: null,
          name: cohortCode,
          code: cohortCode,
          venue: null,
          startsOn: null,
          endsOn: null,
          description: null,
          status: null,
          capacity: null,
        },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const gate = await requireFeature(request, 'volunteers');
  if (!gate.ok) return gate.error;
  if (!canVolunteerUpdate(gate.session)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const { id } = await params;
  const { body, form } = await parseBody(request);
  const updates: Record<string, unknown> = {};

  const action = typeof body?.action === 'string' ? body.action : '';
  if (action === 'approve' || action === 'approved') updates.review_status = 'approved';
  else if (action === 'review') updates.review_status = 'review';
  else if (action === 'flag' || action === 'flagged') updates.review_status = 'flagged';
  else if (action === 'pending') updates.review_status = 'pending';
  else if (isAdminStatus(action)) updates.review_status = action;

  const reasonRaw = body?.reason ?? body?.review_note ?? body?.reviewNote;
  const areaIds = Array.isArray(body?.areas)
    ? body.areas.map(String).map((item: string) => item.trim()).filter(Boolean).slice(0, 20)
    : [];
  let appendReason = '';
  if (typeof reasonRaw === 'string') {
    const trimmed = reasonRaw.trim().slice(0, 2000);
    // Approve/pending without a typed reason keep existing notes.
    if (trimmed) {
      updates.review_note = trimmed;
      appendReason = trimmed;
    }
  }

  for (const key of UPDATABLE) {
    if (body?.[key] === undefined) continue;
    const value = body[key];
    if (BOOLEAN_FIELDS.has(key)) {
      const parsed = parseBoolean(value);
      if (parsed === null) {
        return NextResponse.json({ error: 'INVALID_BOOLEAN', field: key }, { status: 400 });
      }
      updates[key] = parsed;
      continue;
    }
    if (key === 'health_subsectors' || key === 'role_subsectors') {
      if (Array.isArray(value)) {
        updates[key] = value.map(String).filter(Boolean);
      } else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) updates[key] = [];
        else if (trimmed.startsWith('[')) {
          try {
            updates[key] = (JSON.parse(trimmed) as unknown[]).map(String).filter(Boolean);
          } catch {
            updates[key] = trimmed.split(',').map((item) => item.trim()).filter(Boolean);
          }
        } else {
          updates[key] = trimmed.split(',').map((item) => item.trim()).filter(Boolean);
        }
      }
      continue;
    }
    if (key === 'second_id_type' || key === 'second_id_number' || key === 'secondary_phone' || key === 'whatsapp_number' || key === 'middle_name') {
      updates[key] = value === '' || value == null ? null : value;
      continue;
    }
    updates[key] = value;
  }

  if (body?.review_status && isAdminStatus(String(body.review_status))) {
    updates.review_status = body.review_status;
  }

  if (updates.age !== undefined) {
    const age = Number(updates.age);
    if (!Number.isInteger(age)) {
      return NextResponse.json({ error: 'INVALID_AGE' }, { status: 400 });
    }
    updates.age = age;
  }

  const supabase = getSupabaseAdmin();

  if (form) {
    for (const photo of PHOTO_FIELDS) {
      const clearKey = `clear_${photo.formKey}`;
      if (String(body[clearKey] ?? '') === 'true') {
        updates[photo.column] = null;
        continue;
      }
      const pathKey = `${photo.formKey}Path`;
      const directPath = String(form.get(pathKey) || body[pathKey] || '').trim();
      if (directPath) {
        if (!(await validRegistrationUpload(directPath, gate.session.id, 'admin-' + id, photo.formKey, !photo.imagesOnly))) {
          return NextResponse.json({ error: 'UPLOAD_FAILED' }, { status: 502 });
        }
        updates[photo.column] = directPath;
        continue;
      }
      const file = form.get(photo.formKey);
      if (!file || typeof file === 'string') continue;
      const attachment = file as File;
      if (!attachment.size) continue;
      const extension = extensionForMime(attachment.type);
      const objectPath = `admin-${id}${photo.suffix}-${Date.now()}.${extension}`;
      const uploaded = await uploadVolunteerPhoto(attachment, objectPath, { imagesOnly: photo.imagesOnly });
      if ('error' in uploaded) {
        return NextResponse.json(
          { error: uploaded.error },
          { status: uploaded.error === 'UPLOAD_FAILED' ? 500 : 400 },
        );
      }
      updates[photo.column] = uploaded.path;
    }
  }

  const languages = parseLanguages(body.languages);
  const hasLanguageUpdates = languages !== null;

  if (appendReason) {
    const { data: existing, error: existingError } = await supabase
      .from('registrations')
      .select('review_comments, review_status')
      .eq('id', id)
      .maybeSingle();
    if (existingError || !existing) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    const comments = parseReviewComments(existing.review_comments);
    const statusForComment =
      (typeof updates.review_status === 'string' && updates.review_status)
      || existing.review_status
      || 'review';
    comments.push({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      status: String(statusForComment),
      note: appendReason,
      actorName: gate.session.fullName || '',
      areas: areaIds,
    });
    updates.review_comments = comments;
    updates.review_note = appendReason;
  }

  const hasFieldUpdates = Object.keys(updates).length > 0;

  if (!hasFieldUpdates && !hasLanguageUpdates) {
    return NextResponse.json({ error: 'NO_UPDATES' }, { status: 400 });
  }

  type PatchRow = {
    id: string;
    registration_id: string | null;
    first_name: string | null;
    middle_name: string | null;
    last_name: string | null;
    review_status: string | null;
    email_status: string | null;
    device_flag: string | null;
  };
  const patchSelect =
    'id, registration_id, first_name, middle_name, last_name, review_status, email_status, device_flag';
  let data: PatchRow | null = null;

  if (hasFieldUpdates) {
    const result = await supabase
      .from('registrations')
      .update(updates)
      .eq('id', id)
      .select(patchSelect)
      .maybeSingle();
    if (result.error || !result.data) {
      console.error('admin_registration_patch_error', result.error);
      return NextResponse.json({ error: 'UPDATE_FAILED', details: result.error?.message }, { status: 500 });
    }
    data = result.data as PatchRow;
  } else {
    const result = await supabase
      .from('registrations')
      .select(patchSelect)
      .eq('id', id)
      .maybeSingle();
    if (result.error || !result.data) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    data = result.data as PatchRow;
  }

  if (hasLanguageUpdates && languages) {
    const { error: deleteError } = await supabase.from('registration_languages').delete().eq('registration_id', id);
    if (deleteError) {
      console.error('admin_registration_languages_delete_error', deleteError);
      return NextResponse.json({ error: 'UPDATE_FAILED' }, { status: 500 });
    }
    if (languages.length) {
      const { error: insertError } = await supabase.from('registration_languages').insert(
        languages.map((row) => ({
          registration_id: id,
          language_group: row.language_group,
          language: row.language,
          proficiency: row.proficiency,
        })),
      );
      if (insertError) {
        console.error('admin_registration_languages_insert_error', insertError);
        return NextResponse.json({ error: 'UPDATE_FAILED' }, { status: 500 });
      }
    }
  }

  const reviewStatus = typeof updates.review_status === 'string' ? updates.review_status : data.review_status;
  const reviewNote = typeof updates.review_note === 'string' ? updates.review_note : undefined;
  const changedKeys = Object.keys(updates);
  const publicId = String(data.registration_id || '');
  const personName = [data.first_name, data.middle_name, data.last_name].filter(Boolean).join(' ').trim() || 'volunteer';
  await logActivity({
    actor: gate.session,
    action: changedKeys.includes('review_status') ? `volunteer.${reviewStatus || 'update'}` : 'volunteer.update',
    summary: changedKeys.includes('review_status')
      ? `${gate.session.fullName} set ${personName}${publicId ? ` (${publicId})` : ''} to ${reviewStatus}${reviewNote ? `: ${reviewNote.slice(0, 120)}` : ''}`
      : `${gate.session.fullName} updated ${personName}${publicId ? ` (${publicId})` : ''}`,
    entityType: 'registration',
    entityId: id,
    subject: { id, registrationId: publicId, name: personName },
    metadata: {
      fields: changedKeys,
      reviewStatus,
      reviewNote: reviewNote || undefined,
      languagesUpdated: hasLanguageUpdates,
      publicId,
      personName,
    },
    request,
  });

  return NextResponse.json({
    id: data.id,
    status: deriveAdminStatus(data.review_status, data.email_status, data.device_flag),
    reviewNote: reviewNote ?? null,
  });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const gate = await requireFeature(request, 'volunteers');
  if (!gate.ok) return gate.error;
  if (!canVolunteerManage(gate.session)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const { id } = await params;
  const supabase = getSupabaseAdmin();
  const existing = await supabase
    .from('registrations')
    .select('id, registration_id, first_name, middle_name, last_name')
    .eq('id', id)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const publicId = String(existing.data.registration_id || '');
  const personName = [existing.data.first_name, existing.data.middle_name, existing.data.last_name]
    .filter(Boolean)
    .join(' ')
    .trim() || 'volunteer';

  const { error } = await supabase.from('registrations').delete().eq('id', id);
  if (error) {
    console.error('admin_registration_delete_error', error);
    return NextResponse.json({ error: 'DELETE_FAILED' }, { status: 500 });
  }
  await logActivity({
    actor: gate.session,
    action: 'volunteer.delete',
    summary: `${gate.session.fullName} deleted ${personName}${publicId ? ` (${publicId})` : ''}`,
    entityType: 'registration',
    entityId: id,
    subject: { id, registrationId: publicId, name: personName },
    metadata: { publicId, personName },
    request,
  });
  return NextResponse.json({ ok: true });
}
