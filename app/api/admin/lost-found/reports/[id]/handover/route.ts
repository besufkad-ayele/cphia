import { NextRequest, NextResponse } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { accessibleLostFoundTeamIds } from '@/app/lib/lost-found/server';
import { lostFoundHandoverSchema } from '@/app/lib/lost-found/shared';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'lost_found.manage');
  if (!gate.ok) return gate.error;

  const { id } = await context.params;
  const parsed = lostFoundHandoverSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID', message: parsed.error.issues[0]?.message || 'Check the handover details.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: report, error: reportError } = await supabase
      .from('ops_lost_found_reports')
      .select('id, team_id, report_type, status, reference_code')
      .eq('id', id)
      .maybeSingle();
    if (reportError) throw reportError;
    if (!report) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    if (gate.session.role !== 'super_admin') {
      const teamIds = await accessibleLostFoundTeamIds(supabase, gate.session);
      if (!teamIds.includes(report.team_id)) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    if (report.report_type !== 'found' || !['open', 'under_review', 'matched'].includes(report.status)) {
      return NextResponse.json(
        { error: 'ITEM_UNAVAILABLE', message: 'This found item is no longer available for handover.' },
        { status: 409 },
      );
    }

    const { error } = await supabase.rpc('record_lost_found_handover', {
      p_report_id: report.id,
      p_admin_id: gate.session.id,
      p_participant_badge_id: parsed.data.participantBadgeId,
      p_participant_name: parsed.data.participantName || '',
      p_handover_note: parsed.data.handoverNote || '',
      p_badge_verified: parsed.data.badgeVerified,
    });
    if (error) {
      if (error.code === 'P0002' || error.code === '23505') {
        return NextResponse.json(
          { error: 'ITEM_UNAVAILABLE', message: 'This found item has already been handed over or is no longer available.' },
          { status: 409 },
        );
      }
      throw error;
    }

    await logActivity({
      actor: gate.session,
      action: 'lost_found.handover',
      summary: `${gate.session.fullName} recorded a handover for ${report.reference_code}`,
      entityType: 'lost_found_report',
      entityId: report.id,
      metadata: { referenceCode: report.reference_code },
      request,
    });
    return NextResponse.json({ ok: true, referenceCode: report.reference_code });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
