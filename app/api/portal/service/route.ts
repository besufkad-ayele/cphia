import { NextRequest, NextResponse } from 'next/server';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { serviceSummary, type Ratings } from '@/app/lib/evaluations/points';

export const runtime = 'nodejs';

/** The signed-in volunteer's points and days on duty. Supervisor notes stay on the desk. */
export async function GET(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();
  const supabase = getSupabaseAdmin();
  const [marks, evals] = await Promise.all([
    supabase.from('ops_attendance').select('status').eq('registration_id', session.registrationUuid),
    supabase.from('ops_evaluations').select('punctual, tasks, teamwork, guests').eq('registration_id', session.registrationUuid),
  ]);
  if (marks.error || evals.error) return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503 });
  return NextResponse.json(serviceSummary(marks.data ?? [], (evals.data ?? []) as Ratings[]), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
