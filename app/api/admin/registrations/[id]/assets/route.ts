import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { requireFeature } from '@/app/lib/admin/guard';
import { DOWNLOAD_SIGNED_URL_TTL_SECONDS } from '@/app/lib/admin/media-url';
import { ASSET_SLOTS } from '@/app/lib/admin/types';
import { signVolunteerPhotoUrl } from '@/app/lib/storage/volunteer-photos';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

function extensionFromPath(path: string) {
  const match = path.match(/\.([a-z0-9]+)(?:\?|$)/i);
  return match?.[1]?.toLowerCase() || 'bin';
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const gate = await requireFeature(request, 'volunteers');
  if (!gate.ok) return gate.error;
  if (gate.session.role !== 'super_admin') {
    return NextResponse.json({ error: 'FORBIDDEN', message: 'Only super admins can download volunteer assets.' }, { status: 403 });
  }

  const { id } = await context.params;
  const slot = request.nextUrl.searchParams.get('slot');
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('registrations')
    .select('id, registration_id, photo_path, fan_photo_path, fan_photo_back_path, second_id_photo_path, bank_owner_id_photo_path, ureport_screenshot_path')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('admin_assets_lookup_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const record = data as Record<string, string | null>;
  const registrationId = record.registration_id || id;
  const slots = slot
    ? ASSET_SLOTS.filter((item) => item.key === slot)
    : ASSET_SLOTS;

  if (!slots.length) {
    return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });
  }

  const files: Array<{
    slot: string;
    label: string;
    url: string;
    filename: string;
  }> = [];

  for (const item of slots) {
    const path = record[item.pathKey];
    if (!path) continue;
    const url = await signVolunteerPhotoUrl(path, DOWNLOAD_SIGNED_URL_TTL_SECONDS);
    if (!url) continue;
    files.push({
      slot: item.key,
      label: item.label,
      url,
      filename: `${registrationId}-${item.label}.${extensionFromPath(path)}`,
    });
  }

  if (!files.length) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: slot ? 'That file is not on this registration.' : 'No files are attached to this volunteer.' },
      { status: 404 },
    );
  }

  // Single-slot: redirect straight to storage (no bytes through Vercel).
  if (slot && files.length === 1) {
    const file = files[0]!;
    await logActivity({
      actor: gate.session,
      action: 'export.volunteer_asset',
      summary: `${gate.session.fullName} downloaded ${file.label} for ${registrationId}`,
      entityType: 'registration',
      entityId: id,
      subject: { id, registrationId, name: registrationId },
      metadata: { slot: file.slot, publicId: registrationId },
      request,
    });
    return NextResponse.redirect(file.url, 302);
  }

  await logActivity({
    actor: gate.session,
    action: 'export.volunteer_assets',
    summary: `${gate.session.fullName} fetched ${files.length} asset link${files.length === 1 ? '' : 's'} for ${registrationId}`,
    entityType: 'registration',
    entityId: id,
    subject: { id, registrationId, name: registrationId },
    metadata: { count: files.length, publicId: registrationId },
    request,
  });

  return NextResponse.json({
    registrationId,
    expiresInSeconds: DOWNLOAD_SIGNED_URL_TTL_SECONDS,
    files,
  });
}
