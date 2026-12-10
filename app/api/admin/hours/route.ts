import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const gate = await requireCapability(request, 'hours.view');
  if (!gate.ok) {
    const fallback = await requireCapability(request, 'shifts.view');
    if (!fallback.ok) return gate.error;
  }

  const cohortId = request.nextUrl.searchParams.get('cohortId') || '';
  const from = request.nextUrl.searchParams.get('from') || '';
  const to = request.nextUrl.searchParams.get('to') || '';

  try {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from('ops_shift_hours')
      .select(
        'minutes, registration_id, shift_id, ops_shifts(shift_date, cohort_id, name), registrations(registration_id, first_name, middle_name, last_name, sector)',
      );
    const { data, error } = await query.limit(5000);
    if (error) return dbError(error);

    const totals = new Map<string, {
      registrationId: string;
      publicId: string;
      name: string;
      sector: string;
      minutes: number;
      shifts: number;
    }>();

    for (const row of data ?? []) {
      const shift = Array.isArray(row.ops_shifts) ? row.ops_shifts[0] : row.ops_shifts;
      const person = Array.isArray(row.registrations) ? row.registrations[0] : row.registrations;
      if (!person || !row.registration_id) continue;
      if (cohortId && shift?.cohort_id !== cohortId) continue;
      if (from && shift?.shift_date && String(shift.shift_date) < from) continue;
      if (to && shift?.shift_date && String(shift.shift_date) > to) continue;
      const current = totals.get(row.registration_id as string) || {
        registrationId: row.registration_id as string,
        publicId: person.registration_id || '',
        name: [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ').trim(),
        sector: person.sector || '',
        minutes: 0,
        shifts: 0,
      };
      current.minutes += Number(row.minutes || 0);
      current.shifts += 1;
      totals.set(row.registration_id as string, current);
    }

    return NextResponse.json({
      rows: [...totals.values()].sort((a, b) => b.minutes - a.minutes),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
