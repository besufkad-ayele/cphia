import { canVolunteerUpdate } from '@/app/lib/admin/permissions';
import { registrationPath } from '@/app/lib/storage/registration-path';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { requireFeature } from '@/app/lib/admin/guard';
import { messageForRegisterCode } from '@/app/lib/registration-errors';
import {
  createVolunteerPhotoUploadIntent,
  isUploadSlot,
} from '@/app/lib/storage/volunteer-photos';

export const runtime = 'nodejs';

/** Admin: signed upload URL for volunteer create/edit photo slots. */
export async function POST(request: NextRequest) {
  const gate = await requireFeature(request, 'volunteers');
  if (!gate.ok) return gate.error;
  if (!canVolunteerUpdate(gate.session)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const body = await request.json().catch(() => null) as {
    slot?: string;
    mime?: string;
    size?: number;
    objectPrefix?: string;
    allowPdf?: boolean;
  } | null;

  const slot = body?.slot;
  if (!isUploadSlot(slot)) {
    return NextResponse.json({ error: 'INVALID_SLOT', message: 'Unknown upload slot.' }, { status: 400 });
  }

  const prefix = String(body?.objectPrefix || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  if (!prefix) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'Missing upload prefix.' }, { status: 400 });
  }

  const mime = String(body?.mime || 'image/jpeg');
  const size = Number(body?.size || 0);
  const allowPdf = Boolean(body?.allowPdf) && mime === 'application/pdf';
  const objectPath = registrationPath(gate.session.id, prefix.replace(/-\d{13}$/, ''), slot);
  const intent = await createVolunteerPhotoUploadIntent({
    objectPath,
    mime,
    size,
    imagesOnly: !allowPdf,
    allowPdf,
  });

  if ('error' in intent) {
    return NextResponse.json(
      { error: intent.error, message: messageForRegisterCode(intent.error) },
      { status: intent.error === 'PHOTO_TOO_LARGE' ? 413 : 400 },
    );
  }

  return NextResponse.json(intent);
}
