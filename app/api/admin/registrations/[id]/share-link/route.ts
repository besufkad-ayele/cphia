import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { requireFeature } from '@/app/lib/admin/guard';
import { EXPORT_SIGNED_URL_TTL_SECONDS, isMediaSlot } from '@/app/lib/admin/media-url';
import { ASSET_SLOTS } from '@/app/lib/admin/types';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

/** Short-lived Supabase signed URL for clipboard / sharing from the volunteers list. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const volunteersGate = await requireFeature(request, 'volunteers');
  if (!volunteersGate.ok) return volunteersGate.error;

  const { id } = await context.params;
  const slot = request.nextUrl.searchParams.get('slot') || 'photo';
  if (!isMediaSlot(slot)) {
    return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });
  }
  if (slot !== 'photo' && volunteersGate.session.role !== 'super_admin')
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const item = ASSET_SLOTS.find((entry) => entry.key === slot);
  if (!item) return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('registrations')
    .select(`id, ${item.pathKey}`)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('admin_share_link_lookup_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const path = (data as Record<string, string | null>)[item.pathKey];
  if (!path) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'No file for that slot.' }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from('volunteer-photos')
    .createSignedUrl(path, EXPORT_SIGNED_URL_TTL_SECONDS);

  if (signError || !signed?.signedUrl) {
    console.error('admin_share_link_sign_error', signError);
    return NextResponse.json({ error: 'SIGN_FAILED' }, { status: 502 });
  }

  return NextResponse.json({
    url: signed.signedUrl,
    expiresInSeconds: EXPORT_SIGNED_URL_TTL_SECONDS,
    slot,
  }, {headers:{'Cache-Control':'private, no-store'}});
}
