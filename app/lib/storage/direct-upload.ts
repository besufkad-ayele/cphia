'use client';

import type { UploadSlot } from '@/app/lib/storage/volunteer-photos';

type IntentResponse = {
  path: string;
  token: string;
  signedUrl: string;
  mime: string;
  error?: string;
  message?: string;
};

/**
 * Ask the API for a signed upload URL, then PUT the prepared file to Supabase.
 * Returns the storage path to send with the registration/PATCH payload.
 */
export async function uploadFileDirect(options: {
  file: File;
  slot: UploadSlot | 'lostFound';
  intentUrl: string;
  objectPrefix: string;
  headers?: HeadersInit;
  extraIntentBody?: Record<string, string>;
}) {
  const { file, slot, intentUrl, objectPrefix, headers, extraIntentBody } = options;
  const intentResponse = await fetch(intentUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(headers || {}),
    },
    body: JSON.stringify({
      slot,
      mime: file.type || 'image/jpeg',
      size: file.size,
      objectPrefix,
      ...extraIntentBody,
      allowPdf: (file.type || '').includes('pdf'),
    }),
  });

  const intent = (await intentResponse.json().catch(() => null)) as IntentResponse | null;
  if (!intentResponse.ok || !intent?.signedUrl || !intent.path || !intent.token) {
    const code = intent?.error || 'UPLOAD_FAILED';
    throw new Error(intent?.message || `Upload failed (${code}).`);
  }

  const put = await fetch(intent.signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': intent.mime || file.type || 'application/octet-stream',
      'x-upsert': 'false',
    },
    body: file,
  });

  if (!put.ok) {
    // Fallback: Supabase also accepts uploadToSignedUrl-style token query params already in signedUrl.
    throw new Error('Direct upload to storage failed. Please try again.');
  }

  return { path: intent.path, mime: intent.mime };
}
