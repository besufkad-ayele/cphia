import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function shiftMinutes(start: string, end: string) {
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  const startMins = (sh || 0) * 60 + (sm || 0);
  let endMins = (eh || 0) * 60 + (em || 0);
  if (endMins < startMins) endMins += 24 * 60;
  return Math.max(0, endMins - startMins);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const primary = await requireCapability(request, 'hours.close');
  const gate = primary.ok ? primary : await requireCapability(request, 'shifts.edit');
  if (!gate.ok) return gate.error;
  const { id: shiftId } = await params;
  const session = gate.session;

  try {
    const supabase = getSupabaseAdmin();
    const { data: shift, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, name, start_time, end_time')
      .eq('id', shiftId)
      .maybeSingle();
    if (shiftError) return dbError(shiftError);
    if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const { data: existing } = await supabase
      .from('ops_shift_hours')
      .select('id')
      .eq('shift_id', shiftId)
      .limit(1);
    if (existing?.length) {
      return NextResponse.json(
        { error: 'ALREADY_CLOSED', message: 'Hours already recorded for this shift.' },
        { status: 409 },
      );
    }

    const scheduled = shiftMinutes(shift.start_time, shift.end_time);
    const { data: marks, error: marksError } = await supabase
      .from('ops_attendance')
      .select('registration_id, status, checked_in_at')
      .eq('shift_id', shiftId);
    if (marksError) return dbError(marksError);

    const rows = (marks ?? []).map((mark) => {
      let minutes = 0;
      if (mark.status === 'present' || mark.status === 'late') minutes = scheduled;
      return {
        shift_id: shiftId,
        registration_id: mark.registration_id,
        minutes,
        source: 'scheduled',
        note: '',
      };
    });

    if (rows.length) {
      const { error } = await supabase.from('ops_shift_hours').insert(rows);
      if (error) return dbError(error);
    }

    await logActivity({
      actor: session,
      action: 'shift.close_hours',
      summary: `${session.fullName} closed hours for “${shift.name}”`,
      entityType: 'shift',
      entityId: shiftId,
      metadata: { count: rows.length, scheduled },
      request,
    });

    return NextResponse.json({ ok: true, count: rows.length, scheduledMinutes: scheduled });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
