import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import {
  assertSupervisorOwnsShift,
  canLeadMarkAttendance,
  isTeamScopedLead,
} from '@/app/lib/admin/team-scope';
import { normalizeRegistrationId } from '@/app/lib/public-status';
import { signVolunteerPhotoUrls } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

const LATE_GRACE_MINUTES = 15;

function volunteerDisplayName(person: {
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
}) {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ').trim();
}

function isLate(shift: { shift_date: string; start_time: string }, now = new Date()) {
  const start = new Date(`${shift.shift_date}T${String(shift.start_time).slice(0, 8)}`);
  if (Number.isNaN(start.getTime())) return false;
  const graceMs = LATE_GRACE_MINUTES * 60 * 1000;
  return now.getTime() > start.getTime() + graceMs;
}

export async function POST(request: NextRequest) {
  const gate = await requireCapability(request, 'attendance.mark');
  if (!gate.ok) return gate.error;
  if (!canLeadMarkAttendance(gate.session)) {
    return NextResponse.json(
      { error: 'FORBIDDEN', message: 'Your role cannot mark attendance on operational spaces.' },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const shiftId = String(body.shiftId ?? '').trim();
  const rawCode = String(body.registrationId ?? body.code ?? '').trim();
  const preview = body.preview === true;
  const requestedStatusRaw = typeof body.status === 'string' ? body.status.toLowerCase().trim() : '';
  const allowedStatuses = new Set(['present', 'late', 'excused', 'absent']);
  const requestedStatus = allowedStatuses.has(requestedStatusRaw)
    ? (requestedStatusRaw as 'present' | 'late' | 'excused' | 'absent')
    : null;
  const embedded = rawCode.toUpperCase().match(/CPHIA-?26-?\d{6}/)?.[0];
  const registrationId = normalizeRegistrationId(embedded || rawCode);
  if (!shiftId || !registrationId) {
    return NextResponse.json(
      { error: 'INVALID', message: 'Send { shiftId, registrationId }.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: shift, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, name, sheet_status, kind, team_id, shift_date, start_time')
      .eq('id', shiftId)
      .maybeSingle();
    if (shiftError) return dbError(shiftError);
    if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const ownership = await assertSupervisorOwnsShift(supabase, gate.session, shift);
    if (!ownership.ok) {
      return NextResponse.json({ error: 'FORBIDDEN', message: ownership.message }, { status: 403 });
    }

    if (shift.sheet_status === 'verified') {
      return NextResponse.json(
        { error: 'LOCKED', message: 'This sheet is verified. Reopen it before scanning.' },
        { status: 400 },
      );
    }
    if (
      shift.sheet_status === 'submitted'
      && !hasCapability(gate.session, 'attendance.verify')
      && !hasCapability(gate.session, 'attendance.reopen')
    ) {
      return NextResponse.json(
        { error: 'LOCKED', message: 'This sheet is submitted.' },
        { status: 400 },
      );
    }

    const { data: volunteer, error: volunteerError } = await supabase
      .from('registrations')
      .select('id, registration_id, first_name, middle_name, last_name, sector, photo_path, review_status')
      .eq('registration_id', registrationId)
      .maybeSingle();
    if (volunteerError) return dbError(volunteerError);
    if (!volunteer) {
      return NextResponse.json({ error: 'UNKNOWN_CODE', message: 'No volunteer matches that ID.' }, { status: 404 });
    }
    if (volunteer.review_status !== 'approved') {
      return NextResponse.json(
        { error: 'NOT_APPROVED', message: 'Only approved volunteers can be checked in.' },
        { status: 400 },
      );
    }

    if (shift.kind === 'ops' && shift.team_id) {
      if (isTeamScopedLead(gate.session)) {
        const { data: scoped, error: scopedError } = await supabase
          .from('leadership_scope')
          .select('registration_id')
          .eq('admin_id', gate.session.id)
          .eq('team_id', shift.team_id)
          .eq('registration_id', volunteer.id)
          .maybeSingle();
        if (scopedError) return dbError(scopedError);
        if (!scoped) {
          return NextResponse.json(
            { error: 'NOT_ON_TEAM', message: 'That volunteer is not in your assigned roster for this space.' },
            { status: 403 },
          );
        }
      } else {
        const { data: member, error: memberError } = await supabase
          .from('ops_team_members')
          .select('id')
          .eq('team_id', shift.team_id)
          .eq('registration_id', volunteer.id)
          .maybeSingle();
        if (memberError) return dbError(memberError);
        if (!member) {
          return NextResponse.json(
            { error: 'NOT_ON_TEAM', message: 'That volunteer is not assigned to this space.' },
            { status: 400 },
          );
        }
      }
    }

    const { data: existing, error: existingError } = await supabase
      .from('ops_attendance')
      .select('id, status')
      .eq('shift_id', shiftId)
      .eq('registration_id', volunteer.id)
      .maybeSingle();
    if (existingError) return dbError(existingError);

    const personName = volunteerDisplayName(volunteer);
    const suggestedStatus = isLate(shift) ? 'late' : 'present';

    if (preview) {
      let assignedSpace: string | undefined;
      let captainName: string | undefined;
      try {
        const { data: teamMember } = await supabase
          .from('ops_team_members')
          .select('captain_lead_id, cover_lead_id, cover_until, ops_teams(name)')
          .eq('registration_id', volunteer.id)
          .limit(1)
          .maybeSingle();
        if (teamMember) {
          const team = Array.isArray(teamMember.ops_teams) ? teamMember.ops_teams[0] : teamMember.ops_teams;
          assignedSpace = team?.name || undefined;
          const effectiveLeadId =
            teamMember.cover_lead_id && teamMember.cover_until && Date.parse(teamMember.cover_until) > Date.now()
              ? teamMember.cover_lead_id
              : teamMember.captain_lead_id;
          if (effectiveLeadId) {
            const { data: cap } = await supabase
              .from('ops_team_leads')
              .select('admins(full_name, email)')
              .eq('id', effectiveLeadId)
              .maybeSingle();
            const capAdmin = cap ? (Array.isArray(cap.admins) ? cap.admins[0] : cap.admins) : null;
            captainName = capAdmin?.full_name || capAdmin?.email || undefined;
          }
        }
      } catch {
        // Non-fatal
      }

      const media = await signVolunteerPhotoUrls({
        photoUrl: volunteer.photo_path,
        ureportUrl: null,
        fanPhotoUrl: null,
        fanPhotoBackUrl: null,
        secondIdPhotoUrl: null,
        bankOwnerIdPhotoUrl: null,
      });

      return NextResponse.json({
        ok: true,
        preview: true,
        suggestedStatus,
        currentStatus: existing?.status || null,
        person: {
          id: volunteer.id,
          registrationId: volunteer.registration_id,
          name: personName,
          sector: volunteer.sector,
          photoUrl: media.photoUrl,
          assignedSpace,
          captainName,
        },
      });
    }

    if (!requestedStatus && existing && (existing.status === 'present' || existing.status === 'late')) {
      return NextResponse.json(
        {
          error: 'ALREADY_MARKED',
          message: 'Already marked present for this shift.',
          status: existing.status,
          person: {
            id: volunteer.id,
            registrationId: volunteer.registration_id,
            name: personName,
            sector: volunteer.sector,
          },
        },
        { status: 409 },
      );
    }

    const status = requestedStatus ?? suggestedStatus;
    const now = new Date().toISOString();
    const { error: upsertError } = await supabase.from('ops_attendance').upsert(
      {
        shift_id: shiftId,
        registration_id: volunteer.id,
        status,
        notes: 'Scanned badge',
        marked_by: gate.session.id,
        checked_in_at: status === 'present' || status === 'late' ? now : null,
        updated_at: now,
      },
      { onConflict: 'shift_id,registration_id' },
    );
    if (upsertError) return dbError(upsertError);

    await logActivity({
      actor: gate.session,
      action: 'attendance.scan',
      summary: `${gate.session.fullName} scanned ${personName} (${volunteer.registration_id}) as ${status}`,
      entityType: 'registration',
      entityId: volunteer.id,
      metadata: { shiftId, registrationId: volunteer.registration_id, status },
      request,
    });

    return NextResponse.json({
      ok: true,
      status,
      person: {
        id: volunteer.id,
        registrationId: volunteer.registration_id,
        name: personName,
        sector: volunteer.sector,
      },
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
