import { NextRequest, NextResponse } from 'next/server';
import { dbError, requireFeature } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import { supervisedTeamIds } from '@/app/lib/admin/team-scope';
import { accessibleLostFoundTeamIds, activeLostFoundTeamForCohort } from '@/app/lib/lost-found/server';
import { createVolunteerPhotoUploadIntent } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const gate = await requireFeature(request, 'lost_found');
  if (!gate.ok) return gate.error;
  if (!hasCapability(gate.session, 'lost_found.report')) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const body = await request.json().catch(() => null) as {
    slot?: string;
    mime?: string;
    size?: number;
    cohortId?: string;
  } | null;
  if (body?.slot !== 'lostFound' || !body.cohortId) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const team = await activeLostFoundTeamForCohort(supabase, body.cohortId);
    if (!team) return NextResponse.json({ error: 'TEAM_NOT_CONFIGURED' }, { status: 409 });

    if (gate.session.role !== 'super_admin') {
      const assignedTeamIds = await accessibleLostFoundTeamIds(supabase, gate.session);
      const scope = await supervisedTeamIds(supabase, gate.session);
      if (scope && !assignedTeamIds.includes(team.id)) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    const intent = await createVolunteerPhotoUploadIntent({
      objectPath: `lost-found/admin/${gate.session.id}/${crypto.randomUUID()}.bin`,
      mime: String(body.mime || ''),
      size: Number(body.size || 0),
      imagesOnly: true,
    });
    if ('error' in intent) {
      return NextResponse.json({ error: intent.error }, { status: intent.error === 'PHOTO_TOO_LARGE' ? 413 : 400 });
    }
    return NextResponse.json(intent);
  } catch (error) {
    return dbError(error as { message?: string });
  }
}
