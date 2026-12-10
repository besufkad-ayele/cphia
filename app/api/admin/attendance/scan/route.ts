import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import {
  assertSupervisorOwnsShift,
  canLeadMarkAttendance,
} from '@/app/lib/admin/team-scope';
import { normalizeRegistrationId } from '@/app/lib/public-status';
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
      .select('id, registration_id, first_name, middle_name, last_name, sector, review_status')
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

    const { data: existing, error: existingError } = await supabase
      .from('ops_attendance')
      .select('id, status')
      .eq('shift_id', shiftId)
      .eq('registration_id', volunteer.id)
      .maybeSingle();
    if (existingError) return dbError(existingError);
    if (existing && (existing.status === 'present' || existing.status === 'late')) {
      return NextResponse.json(
        {
          error: 'ALREADY_MARKED',
          message: 'Already marked present for this shift.',
          status: existing.status,
          person: {
            id: volunteer.id,
            registrationId: volunteer.registration_id,
            name: volunteerDisplayName(volunteer),
            sector: volunteer.sector,
          },
        },
        { status: 409 },
      );
    }

    const status = isLate(shift) ? 'late' : 'present';
    const now = new Date().toISOString();
    const { error: upsertError } = await supabase.from('ops_attendance').upsert(
      {
        shift_id: shiftId,
        registration_id: volunteer.id,
        status,
        notes: 'Scanned badge',
        marked_by: gate.session.id,
        checked_in_at: now,
        updated_at: now,
      },
      { onConflict: 'shift_id,registration_id' },
    );
    if (upsertError) return dbError(upsertError);

    const personName = volunteerDisplayName(volunteer);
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
