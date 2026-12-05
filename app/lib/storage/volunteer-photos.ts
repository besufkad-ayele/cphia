import { VIEW_SIGNED_URL_TTL_SECONDS } from '@/app/lib/admin/media-url';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import {
  MAX_IMAGE_OUTPUT_BYTES,
  MAX_UPLOAD_BYTES,
  extensionForMime,
  resolveUploadMime,
} from '@/app/lib/uploads';

export { extensionForMime };

const BUCKET = 'volunteer-photos';

export const UPLOAD_SLOTS = [
  'photo',
  'fanPhoto',
  'fanPhotoBack',
  'secondIdPhoto',
  'bankOwnerIdPhoto',
  'ureportScreenshot',
] as const;

export type UploadSlot = (typeof UPLOAD_SLOTS)[number];

export function isUploadSlot(value: string | null | undefined): value is UploadSlot {
  return Boolean(value && (UPLOAD_SLOTS as readonly string[]).includes(value));
}

export async function signVolunteerPhotoUrl(
  path: string | null | undefined,
  expiresInSeconds = VIEW_SIGNED_URL_TTL_SECONDS,
): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) {
    console.error('volunteer_photo_sign_error', error);
    return null;
  }
  return data.signedUrl;
}

export async function signVolunteerPhotoUrls(
  paths: Record<string, string | null | undefined>,
  expiresInSeconds = VIEW_SIGNED_URL_TTL_SECONDS,
): Promise<Record<string, string | null>> {
  const entries = await Promise.all(
    Object.entries(paths).map(async ([key, path]) => [key, await signVolunteerPhotoUrl(path, expiresInSeconds)] as const),
  );
  return Object.fromEntries(entries);
}

/**
 * Create a short-lived signed upload URL so the browser can PUT bytes
 * straight to Supabase Storage (no image body through Vercel).
 */
export async function createVolunteerPhotoUploadIntent(options: {
  objectPath: string;
  mime: string;
  size: number;
  imagesOnly?: boolean;
  allowPdf?: boolean;
}) {
  const { objectPath, mime, size, imagesOnly, allowPdf } = options;
  if (size <= 0 || size > MAX_UPLOAD_BYTES) {
    return { error: 'PHOTO_TOO_LARGE' as const };
  }

  const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
  const isPdf = normalizedMime === 'application/pdf';
  const isJpeg = normalizedMime === 'image/jpeg';

  if (imagesOnly && !isJpeg) {
    return { error: 'INVALID_PHOTO' as const };
  }
  if (!isJpeg && !(allowPdf && isPdf)) {
    return { error: 'INVALID_PHOTO' as const };
  }
  if (isJpeg && size > MAX_IMAGE_OUTPUT_BYTES) {
    return { error: 'PHOTO_TOO_LARGE' as const };
  }

  const extension = extensionForMime(normalizedMime);
  const path = objectPath.replace(/\.[^.]+$/, '') + `.${extension}`;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, {
    upsert: true,
  });
  if (error || !data?.signedUrl || !data.token) {
    console.error('volunteer_photo_signed_upload_error', error);
    return { error: 'UPLOAD_FAILED' as const };
  }

  return {
    path: data.path || path,
    token: data.token,
    signedUrl: data.signedUrl,
    mime: normalizedMime,
  };
}

/** Verify an object exists at path after a direct client upload. */
export async function volunteerPhotoExists(path: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage.from(BUCKET).exists(path);
  if (error) {
    // Fallback for older Storage APIs / transient errors.
    return Boolean(await signVolunteerPhotoUrl(path, 60));
  }
  return Boolean(data);
}

export async function uploadVolunteerPhoto(
  file: File,
  objectPath: string,
  options?: { imagesOnly?: boolean },
) {
  if (file.size > MAX_UPLOAD_BYTES) return { error: 'PHOTO_TOO_LARGE' as const };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const resolved = resolveUploadMime(file, bytes, options);
  // API keeps a single client-facing code; HEIC is still an unsupported photo format.
  if ('error' in resolved) return { error: 'INVALID_PHOTO' as const };

  // Clients must prepare images to JPEG; reject raw HEIC/PNG/WebP bypasses for photo slots.
  if (resolved.mime !== 'application/pdf') {
    if (resolved.mime !== 'image/jpeg' && resolved.mime !== 'image/jpg') {
      return { error: 'INVALID_PHOTO' as const };
    }
    if (file.size > MAX_IMAGE_OUTPUT_BYTES) {
      return { error: 'PHOTO_TOO_LARGE' as const };
    }
  }

  // Keep caller path when it already has the right extension; otherwise swap it.
  const path =
    objectPath.replace(/\.[^.]+$/, '') + `.${resolved.extension}`;

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: resolved.mime,
    upsert: true,
  });
  if (error) {
    console.error('volunteer_photo_upload_error', error);
    return { error: 'UPLOAD_FAILED' as const };
  }
  return { path, mime: resolved.mime };
}
