import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

type Context = { params: Promise<{ id: string }> };
const input = z.object({
  members: z.array(z.string().uuid()).min(1).max(1000),
  lead: z.string().uuid().nullable(),
  until: z.string().datetime().nullable(),
});
const unavailable = () => NextResponse.json({
  message: 'Assignment data unavailable. Check database migration 037 and try again.',
}, { status: 503 });

export async function GET(request: NextRequest, { params }: Context) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  const db = getSupabaseAdmin();
  const [roster, history] = await Promise.all([
    db.from('ops_team_members').select('id,captain_lead_id,cover_lead_id,cover_until').eq('team_id', id),
    db.from('ops_assignment_history').select('*').eq('team_id', id).order('id', { ascending: false }).limit(50),
  ]);
  if (roster.error || history.error) return unavailable();
  return NextResponse.json({ roster: roster.data, history: history.data }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest, { params }: Context) {
  const gate = await requireCapability(request, 'teams.edit');
  if (!gate.ok) return gate.error;
  const { id } = await params;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site') return NextResponse.json({}, { status: 400 });
  const { members, lead, until } = parsed.data;
  const { error } = await getSupabaseAdmin().rpc('assign_captain', {
    p_actor: gate.session.id, p_team: id, p_members: members, p_lead: lead, p_until: until,
  });
  if (error?.code === 'P0001') return NextResponse.json({
    message: 'Check the active team, selected members, captain and replacement end time.',
  }, { status: 409 });
  return error ? unavailable() : NextResponse.json({ ok: true });
}
