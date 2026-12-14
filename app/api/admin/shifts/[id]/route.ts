import { shiftTrainingGate, trainingReason } from '@/app/lib/courses/deployment';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { isShiftKind } from '@/app/lib/admin/ops';
import { parseShiftSectors } from '@/app/lib/admin/shift-sectors';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function shiftPayload(body: Record<string, unknown>) {
  const kindRaw = String(body.kind ?? 'training');
  const kind = isShiftKind(kindRaw) ? kindRaw : 'training';
  const teamId = body.teamId ? String(body.teamId) : null;
  const { sector, sectors } = parseShiftSectors(body);
  const blockId = body.blockId === null || body.blockId === ''
    ? null
    : body.blockId
      ? String(body.blockId)
      : undefined;
  return {
    cohort_id: String(body.cohortId ?? ''),
    name: String(body.name ?? '').trim().slice(0, 120),
    shift_date: String(body.date ?? ''),
    start_time: String(body.startTime ?? ''),
    end_time: String(body.endTime ?? ''),
    location: String(body.location ?? '').trim().slice(0, 160),
    sector,
    sectors,
    capacity: Math.max(0, Number(body.capacity) || 0),
    notes: String(body.notes ?? '').trim().slice(0, 1000),
    kind,
    team_id: kind === 'ops' ? teamId : null,
    ...(blockId !== undefined ? { block_id: blockId } : {}),
  };
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'shifts.edit');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const payload = shiftPayload(body);
  if (!payload.cohort_id || !payload.name || !payload.shift_date || !payload.start_time || !payload.end_time) {
    return NextResponse.json({ error: 'INVALID' }, { status: 400 });
  }
  if (payload.kind === 'ops' && !payload.team_id) {
    return NextResponse.json({ error: 'INVALID', message: 'Ops shifts need a floor team.' }, { status: 400 });
  }
  try {
    const supabase = getSupabaseAdmin();
    if (payload.team_id) {
      const { data: team, error: teamError } = await supabase
        .from('ops_teams')
        .select('id, cohort_id')
        .eq('id', payload.team_id)
        .maybeSingle();
      if (teamError) return dbError(teamError);
      if (!team) return NextResponse.json({ error: 'NOT_FOUND', message: 'Team not found.' }, { status: 404 });
      if (team.cohort_id !== payload.cohort_id) {
        return NextResponse.json({ error: 'INVALID', message: 'Team must belong to the same event/cohort.' }, { status: 400 });
      }
    }

    const warning = await shiftTrainingGate(payload.team_id, body);
    if (warning) return warning;

    const { error } = await supabase.from('ops_shifts').update(payload).eq('id', id);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'shift.update',
      summary: `${gate.session.fullName} updated shift “${payload.name}”`,
      entityType: 'shift',
      entityId: id,
      metadata: { ...payload, trainingReason: trainingReason(body) || undefined },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'shifts.delete');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('ops_shifts').delete().eq('id', id);
    if (error) return dbError(error);
    await logActivity({
      actor: gate.session,
      action: 'shift.delete',
      summary: `${gate.session.fullName} deleted a shift`,
      entityType: 'shift',
      entityId: id,
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
