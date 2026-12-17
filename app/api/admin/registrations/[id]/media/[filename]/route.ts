import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isMediaSlot } from '@/app/lib/admin/media-url';
import { requireFeature } from '@/app/lib/admin/guard';
import { ASSET_SLOTS } from '@/app/lib/admin/types';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; filename: string }> },
) {
  // Same gate as registration detail — floor staff with attendance can view ID photos.
  const volunteersGate = await requireFeature(request, 'volunteers');
  const attendanceGate = volunteersGate.ok ? null : await requireFeature(request, 'attendance');
  if (!volunteersGate.ok && !attendanceGate?.ok) {
    return volunteersGate.error;
  }

  const { id } = await context.params;
  const slot = request.nextUrl.searchParams.get('slot');
  if (!isMediaSlot(slot)) {
    return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });
  }

  if (!volunteersGate.ok && slot !== 'photo' && slot !== 'fanPhoto') return volunteersGate.error;
  const item = ASSET_SLOTS.find((entry) => entry.key === slot);
  if (!item) return NextResponse.json({ error: 'INVALID_SLOT' }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('registrations')
    .select(`id, ${item.pathKey}`)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('admin_media_lookup_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const path = (data as Record<string, string | null>)[item.pathKey];
  if (!path) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const downloaded = await supabase.storage.from('volunteer-photos').download(path);
  if (downloaded.error || !downloaded.data) {
    console.error('admin_media_download_error', downloaded.error);
    return NextResponse.json({ error: 'DOWNLOAD_FAILED' }, { status: 502 });
  }

  const bytes = await downloaded.data.arrayBuffer();
  const contentType = downloaded.data.type || 'application/octet-stream';
  return new NextResponse(bytes, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${path.split('/').pop() || item.label}"`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
