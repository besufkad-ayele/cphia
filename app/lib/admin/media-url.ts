import { ASSET_SLOTS } from '@/app/lib/admin/types';

export type MediaSlot = (typeof ASSET_SLOTS)[number]['key'];

const SLOT_KEYS = new Set<string>(ASSET_SLOTS.map((slot) => slot.key));

export function isMediaSlot(value: string | null | undefined): value is MediaSlot {
  return Boolean(value && SLOT_KEYS.has(value));
}

/** Stable same-origin URL — auth via admin cookie. Used for in-app view / copy from the list. */
export function adminRegistrationMediaUrl(
  registrationId: string,
  slot: MediaSlot,
  storagePath: string | null | undefined,
) {
  if (!storagePath) return null;
  const base = storagePath.split('/').pop() || `${slot}.bin`;
  const safe = base.replace(/[^a-zA-Z0-9._-]+/g, '_') || `${slot}.bin`;
  return `/api/admin/registrations/${registrationId}/media/${encodeURIComponent(safe)}?slot=${encodeURIComponent(slot)}`;
}

/**
 * Max practical Supabase Storage signed-URL lifetime for Excel/CSV exports.
 * Matches ~10y tokens (iat→exp) used by this project; revisit later for true permanence.
 */
export const EXPORT_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365 * 10;

/** Short-lived signed URLs for in-app viewing (identity dialog, volunteer detail). */
export const VIEW_SIGNED_URL_TTL_SECONDS = 60 * 60;

/** Signed URLs for one-off asset downloads. */
export const DOWNLOAD_SIGNED_URL_TTL_SECONDS = 60 * 15;
