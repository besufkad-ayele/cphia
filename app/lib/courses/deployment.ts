import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

// Existing installations can continue staffing until migration 029 is applied.
export async function trainingGate(teamId: string, ids: string[], acknowledged: boolean) {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc('training_readiness', { p_team: teamId, p_people: ids });
  if (error) {
    if (error.code === 'PGRST202' && error.message.includes('training_readiness')) return null;
    throw error;
  }
  if (!data?.pending) return null;
  const message = data.pending + ' volunteer(s) have unfinished mandatory training.';
  if (data.blocked)
    return NextResponse.json(
      { error: 'TRAINING_REQUIRED', message: message + ' This event requires completion before deployment.' },
      { status: 409 },
    );
  if (!acknowledged)
    return NextResponse.json(
      { error: 'TRAINING_WARNING', message: message + ' Confirm to continue.' },
      { status: 409 },
    );
  return null;
}

export function trainingReason(body: Record<string, unknown>) {
  return typeof body.trainingReason === 'string' ? body.trainingReason.trim().slice(0, 500) : '';
}

export async function shiftTrainingGate(team: string | null, body: Record<string, unknown>) {
  if (!team) return null;
  const ids: string[] = [];
  for (;;) {
    const { data, error } = await getSupabaseAdmin()
      .from('ops_team_members')
      .select('registration_id')
      .eq('team_id', team)
      .order('id')
      .range(ids.length, ids.length + 499);
    if (error) throw error;
    ids.push(...(data ?? []).map((r) => r.registration_id));
    if (!data || data.length < 500) break;
  }
  return ids.length ? trainingGate(team, ids, !!trainingReason(body)) : null;
}
