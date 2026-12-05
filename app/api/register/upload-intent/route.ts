import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { messageForRegisterCode } from '@/app/lib/registration-errors';
import { getRegistrationOpen } from '@/app/lib/registration-open';
import {
  createVolunteerPhotoUploadIntent,
  isUploadSlot,
} from '@/app/lib/storage/volunteer-photos';

export const runtime = 'nodejs';

const SLOT_SUFFIX: Record<string, string> = {
  photo: '',
  fanPhoto: '-fan',
  fanPhotoBack: '-fan-back',
  secondIdPhoto: '-second-id',
  bankOwnerIdPhoto: '-bank-owner',
  ureportScreenshot: '-ureport',
};

/** Public: signed upload URL so registration photos never transit Vercel. */
export async function POST(request: NextRequest) {
  if (!(await getRegistrationOpen())) {
    return NextResponse.json(
      { error: 'REGISTRATION_CLOSED', message: messageForRegisterCode('REGISTRATION_CLOSED') },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => null) as {
    slot?: string;
    mime?: string;
    size?: number;
    objectPrefix?: string;
  } | null;

  const slot = body?.slot;
  if (!isUploadSlot(slot)) {
    return NextResponse.json({ error: 'INVALID_SLOT', message: 'Unknown upload slot.' }, { status: 400 });
  }

  const prefix = String(body?.objectPrefix || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
  if (!prefix) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'Missing upload prefix.' }, { status: 400 });
  }

  const mime = String(body?.mime || 'image/jpeg');
  const size = Number(body?.size || 0);
  const suffix = SLOT_SUFFIX[slot] ?? `-${slot}`;
  const objectPath = `${prefix}${suffix}.bin`;

  const intent = await createVolunteerPhotoUploadIntent({
    objectPath,
    mime,
    size,
    imagesOnly: true,
  });

  if ('error' in intent) {
    return NextResponse.json(
      { error: intent.error, message: messageForRegisterCode(intent.error) },
      { status: intent.error === 'PHOTO_TOO_LARGE' ? 413 : 400 },
    );
  }

  return NextResponse.json(intent);
}
