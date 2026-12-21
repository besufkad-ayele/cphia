import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dbError, requireFeature } from '@/app/lib/admin/guard';
import { canVolunteerUpdate } from '@/app/lib/admin/permissions';
import { loadScores } from '@/app/lib/evaluations/load-scores';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

/** Private volunteer scores: everyone, or one person with ?registration=. Desk only. */
export async function GET(request: NextRequest) {
  const gate = await requireFeature(request, 'volunteers');
  if (!gate.ok) return gate.error;
  if (!canVolunteerUpdate(gate.session)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const one = request.nextUrl.searchParams.get('registration');
  try {
    const scores = await loadScores(getSupabaseAdmin(), one ? [one] : undefined);
    if (one) return NextResponse.json({ score: scores[0] ?? null });
    scores.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
    return NextResponse.json({ scores }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
