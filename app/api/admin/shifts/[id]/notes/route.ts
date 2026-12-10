import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'shifts.view');
  if (!gate.ok) return gate.error;
  const { id: shiftId } = await params;

  try {
    const supabase = getSupabaseAdmin();
    const { data: shift, error: shiftError } = await supabase
      .from('ops_shifts')
      .select('id, location, cohort_id, shift_date, start_time')
      .eq('id', shiftId)
      .maybeSingle();
    if (shiftError) return dbError(shiftError);
    if (!shift) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    const { data: notes, error: notesError } = await supabase
      .from('ops_shift_notes')
      .select('id, kind, body, created_at, created_by')
      .eq('shift_id', shiftId)
      .order('created_at', { ascending: false });
    if (notesError) return dbError(notesError);

    let previousHandover: { id: string; body: string; created_at: string } | null = null;
    if (shift.location) {
      const { data: previous } = await supabase
        .from('ops_shifts')
        .select('id')
        .eq('location', shift.location)
        .eq('cohort_id', shift.cohort_id)
        .lt('shift_date', shift.shift_date)
        .order('shift_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (previous?.id) {
        const { data: handover } = await supabase
          .from('ops_shift_notes')
          .select('id, body, created_at')
          .eq('shift_id', previous.id)
          .eq('kind', 'handover')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (handover) {
          previousHandover = {
            id: String(handover.id),
            body: String(handover.body),
            created_at: String(handover.created_at),
          };
        }
      }
    }

    return NextResponse.json({ notes: notes ?? [], previousHandover });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'shifts.edit');
  if (!gate.ok) return gate.error;
  const { id: shiftId } = await params;
  const body = await request.json().catch(() => ({}));
  const kind = String(body.kind ?? 'note');
  const text = String(body.body ?? '').trim().slice(0, 4000);
  if (!['note', 'incident', 'handover'].includes(kind) || !text) {
    return NextResponse.json({ error: 'INVALID', message: 'kind and body are required.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('ops_shift_notes')
      .insert({
        shift_id: shiftId,
        kind,
        body: text,
        created_by: gate.session.id,
      })
      .select('id, kind, body, created_at')
      .maybeSingle();
    if (error) return dbError(error);
    return NextResponse.json({ ok: true, note: data });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
