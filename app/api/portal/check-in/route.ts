import { NextRequest, NextResponse } from 'next/server';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { loadPortalFormProgress, loadPortalProfile } from '@/app/lib/portal/volunteer-data';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

const LATE_GRACE_MINUTES = 15;

function isLate(shift: { shift_date: string; start_time: string }, now = new Date()) {
  const start = new Date(`${shift.shift_date}T${String(shift.start_time).slice(0, 8)}`);
  if (Number.isNaN(start.getTime())) return false;
  return now.getTime() > start.getTime() + LATE_GRACE_MINUTES * 60 * 1000;
}

export async function POST(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  const body = await request.json().catch(() => ({}));
  const shiftId = String(body.shiftId ?? '').trim();
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const accuracy = body.accuracy == null ? null : Number(body.accuracy);

  if (!shiftId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: 'INVALID', message: 'shiftId, lat, and lng are required.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const profile = await loadPortalProfile(supabase, session.registrationUuid);
    if (!profile) return portalUnauthorized();
    if (profile.review_status !== 'approved') {
      return NextResponse.json(
        { error: 'NOT_APPROVED', message: 'Only approved volunteers can check in.' },
        { status: 403 },
      );
    }

    const forms = await loadPortalFormProgress(supabase, session.registrationUuid, profile.cohort);
    if (!forms.unlocked) {
      return NextResponse.json(
        { error: 'FORMS_REQUIRED', message: 'Complete at least two required forms before check-in.' },
        { status: 403 },
      );
    }

    const { data: shift, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, team_id, shift_date, start_time, kind, sheet_status')
      .eq('id', shiftId)
      .maybeSingle();
    if (shiftError) throw shiftError;
    if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (shift.sheet_status === 'verified') {
      return NextResponse.json({ error: 'LOCKED', message: 'This shift sheet is locked.' }, { status: 400 });
    }

    if (shift.team_id) {
      const { data: member } = await supabase
        .from('ops_team_members')
        .select('id')
        .eq('team_id', shift.team_id)
        .eq('registration_id', session.registrationUuid)
        .maybeSingle();
      if (!member) {
        return NextResponse.json(
          { error: 'NOT_ON_TEAM', message: 'You are not assigned to this shift’s space.' },
          { status: 403 },
        );
      }
    }

    const status = isLate(shift) ? 'late' : 'present';
    const now = new Date().toISOString();

    const { error: attendanceError } = await supabase.from('ops_attendance').upsert(
      {
        shift_id: shiftId,
        registration_id: session.registrationUuid,
        status,
        notes: 'Portal check-in',
        checked_in_at: now,
        updated_at: now,
      },
      { onConflict: 'shift_id,registration_id' },
    );
    if (attendanceError) throw attendanceError;

    const { error: locationError } = await supabase.from('ops_checkin_locations').insert({
      registration_id: session.registrationUuid,
      shift_id: shiftId,
      team_id: shift.team_id,
      lat,
      lng,
      accuracy: Number.isFinite(accuracy as number) ? accuracy : null,
      source: 'volunteer',
      recorded_at: now,
    });
    if (locationError) throw locationError;

    await supabase
      .from('registrations')
      .update({ location_request_at: null })
      .eq('id', session.registrationUuid);

    return NextResponse.json({ ok: true, status, recordedAt: now });
  } catch (error) {
    console.error('portal_checkin_error', error);
    return NextResponse.json({ error: 'CHECKIN_FAILED' }, { status: 500 });
  }
}
