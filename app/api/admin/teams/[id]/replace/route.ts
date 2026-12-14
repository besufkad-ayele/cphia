import { trainingGate, trainingReason } from '@/app/lib/courses/deployment';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

/** Promote a backup member into primary (optionally demote a no-show primary). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireCapability(request, 'teams.members');
  if (!gate.ok) return gate.error;
  const { id: teamId } = await params;
  const body = await request.json().catch(() => ({}));
  const backupMemberId = String(body.backupMemberId ?? '').trim();
  const replaceMemberId = String(body.replaceMemberId ?? '').trim();
  const markPresentShiftId = String(body.shiftId ?? '').trim();

  if (!backupMemberId) {
    return NextResponse.json(
      { error: 'INVALID', message: 'backupMemberId is required.' },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: backup, error: backupError } = await supabase
      .from('ops_team_members')
      .select('id, registration_id, assignment_role')
      .eq('id', backupMemberId)
      .eq('team_id', teamId)
      .maybeSingle();
    if (backupError) return dbError(backupError);
    if (!backup) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (backup.assignment_role !== 'backup') {
      return NextResponse.json(
        { error: 'NOT_BACKUP', message: 'That roster row is not a backup volunteer.' },
        { status: 400 },
      );
    }

    const warning = await trainingGate(teamId, [backup.registration_id], body.confirmTraining === true && !!trainingReason(body));
    if (warning) return warning;

    if (replaceMemberId) {
      const { data: primary, error: primaryError } = await supabase
        .from('ops_team_members')
        .select('id, registration_id, assignment_role')
        .eq('id', replaceMemberId)
        .eq('team_id', teamId)
        .maybeSingle();
      if (primaryError) return dbError(primaryError);
      if (!primary) {
        return NextResponse.json({ error: 'NOT_FOUND', message: 'Primary member not found.' }, { status: 404 });
      }
      await supabase
        .from('ops_team_members')
        .update({ assignment_role: 'backup' })
        .eq('id', primary.id);
    }

    const { error: promoteError } = await supabase
      .from('ops_team_members')
      .update({ assignment_role: 'primary' })
      .eq('id', backup.id);
    if (promoteError) return dbError(promoteError);

    if (markPresentShiftId) {
      const now = new Date().toISOString();
      await supabase.from('ops_attendance').upsert(
        {
          shift_id: markPresentShiftId,
          registration_id: backup.registration_id,
          status: 'present',
          notes: 'Promoted from backup',
          marked_by: gate.session.id,
          checked_in_at: now,
          updated_at: now,
        },
        { onConflict: 'shift_id,registration_id' },
      );
    }

    await logActivity({
      actor: gate.session,
      action: 'team.replace_backup',
      summary: `${gate.session.fullName} promoted a backup volunteer on a floor team`,
      entityType: 'team',
      entityId: teamId,
      metadata: { trainingReason: body.confirmTraining === true ? trainingReason(body) : undefined, backupMemberId, replaceMemberId: replaceMemberId || null, shiftId: markPresentShiftId || null },
      request,
    });

    return NextResponse.json({ ok: true, promotedRegistrationId: backup.registration_id });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
