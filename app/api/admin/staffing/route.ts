import { readAll } from '@/app/lib/supabase/read-all';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { localDateParam } from '@/app/lib/admin/floor-board';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const gate = await requireCapability(request, 'staffing.view');
  if (!gate.ok) {
    const shiftsGate = await requireCapability(request, 'shifts.view');
    if (!shiftsGate.ok) return gate.error;
  }

  const date = localDateParam(request.nextUrl.searchParams.get('date'));
  const cohortId = request.nextUrl.searchParams.get('cohortId') || '';

  try {
    const supabase = getSupabaseAdmin();
    let shiftsQuery = supabase
      .from('ops_shifts')
      .select('id, sector, sectors, capacity, cohort_id')
      .eq('shift_date', date);
    if (cohortId) shiftsQuery = shiftsQuery.eq('cohort_id', cohortId);
    const { data: shifts, error: shiftsError } = await shiftsQuery;
    if (shiftsError) return dbError(shiftsError);

    const shiftIds = (shifts ?? []).map((shift) => shift.id as string);
    // Read page by page: a busy day has far more than the API's 1,000 rows per request.
    const marks: Array<Record<string, unknown>> = [];
    for (let i = 0; i < shiftIds.length; i += 100) {
      const page = await readAll<Record<string, unknown>>((from, to) =>
        supabase
          .from('ops_attendance')
          .select('id, shift_id, registration_id, status, registrations(sector)')
          .in('shift_id', shiftIds.slice(i, i + 100))
          .in('status', ['present', 'late'])
          .order('id', { ascending: true })
          .range(from, to));
      if (page.error) return dbError(page.error as never);
      marks.push(...page.data);
    }

    const demand = new Map<string, number>();
    for (const shift of shifts ?? []) {
      const sector = String(shift.sector || '').trim();
      if (!sector) continue;
      demand.set(sector, (demand.get(sector) || 0) + Number(shift.capacity || 0));
    }

    const present = new Map<string, Set<string>>();
    for (const mark of marks) {
      const person = Array.isArray(mark.registrations) ? mark.registrations[0] : mark.registrations;
      const sector = String((person as { sector?: string } | null)?.sector || '').trim();
      if (!sector || !mark.registration_id) continue;
      if (!present.has(sector)) present.set(sector, new Set());
      present.get(sector)!.add(mark.registration_id as string);
    }

    let cohortCode = '';
    if (cohortId) {
      const { data: cohort } = await supabase.from('ops_cohorts').select('code').eq('id', cohortId).maybeSingle();
      cohortCode = cohort?.code || '';
    }
    const pool = await readAll<{ sector: string | null }>((from, to) => {
      let q = supabase.from('registrations').select('id, sector').eq('review_status', 'approved');
      if (cohortCode) q = q.eq('cohort', cohortCode);
      return q.order('id', { ascending: true }).range(from, to);
    });
    if (pool.error) return dbError(pool.error as never);
    const poolRows = pool.data;
    const approvedPool = new Map<string, number>();
    for (const row of poolRows ?? []) {
      const sector = String(row.sector || '').trim();
      if (!sector) continue;
      approvedPool.set(sector, (approvedPool.get(sector) || 0) + 1);
    }

    const { data: training, error: trainingError } = await supabase.rpc('training_by_sector', {
      p_events: [...new Set((shifts ?? []).map((s) => s.cohort_id).filter(Boolean))],
    });
    if (trainingError && trainingError.code !== 'PGRST202') return dbError(trainingError);
    const pending = new Map<string, number>();
    for (const row of training ?? []) pending.set(row.sector, Number(row.pending));

    const sectors = new Set([...demand.keys(), ...present.keys(), ...approvedPool.keys()]);
    const rows = [...sectors]
      .sort((a, b) => a.localeCompare(b))
      .map((sector) => {
        const demandCount = demand.get(sector) || 0;
        const presentCount = present.get(sector)?.size || 0;
        return {
          sector,
          demand: demandCount,
          present: presentCount,
          gap: Math.max(0, demandCount - presentCount),
          trainingPending: trainingError ? null : pending.get(sector) ?? 0,
          approvedPool: approvedPool.get(sector) || 0,
        };
      });

    return NextResponse.json({ date, cohortId: cohortId || null, rows });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
