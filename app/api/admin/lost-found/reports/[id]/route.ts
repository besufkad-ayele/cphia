import { NextRequest, NextResponse } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { accessibleLostFoundTeamIds } from '@/app/lib/lost-found/server';
import { lostFoundReportStatuses } from '@/app/lib/lost-found/shared';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'lost_found.manage');
  if (!gate.ok) return gate.error;
  const { id } = await context.params;
  const body = await request.json().catch(() => null) as { status?: string } | null;
  if (!body?.status || !(lostFoundReportStatuses as readonly string[]).includes(body.status) || body.status === 'returned') {
    return NextResponse.json({ error: 'INVALID', message: 'Choose a valid report status.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: report, error: reportError } = await supabase
      .from('ops_lost_found_reports')
      .select('id, team_id, status')
      .eq('id', id)
      .maybeSingle();
    if (reportError) throw reportError;
    if (!report) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

    if (report.status === 'returned') {
      return NextResponse.json(
        { error: 'HANDOVER_LOCKED', message: 'A completed handover cannot be changed through report status.' },
        { status: 409 },
      );
    }

    if (gate.session.role !== 'super_admin') {
      const teamIds = await accessibleLostFoundTeamIds(supabase, gate.session);
      if (!teamIds.includes(report.team_id)) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    const { error } = await supabase
      .from('ops_lost_found_reports')
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    await logActivity({
      actor: gate.session,
      action: 'lost_found.status',
      summary: `${gate.session.fullName} changed a Lost & Found report status`,
      entityType: 'lost_found_report',
      entityId: id,
      metadata: { previousStatus: report.status, status: body.status },
      request,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
