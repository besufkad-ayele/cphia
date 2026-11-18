import { ASSET_SLOTS } from '@/app/lib/admin/types';

export type MediaSlot = (typeof ASSET_SLOTS)[number]['key'];

const SLOT_KEYS = new Set<string>(ASSET_SLOTS.map((slot) => slot.key));

export function isMediaSlot(value: string | null | undefined): value is MediaSlot {
  return Boolean(value && SLOT_KEYS.has(value));
}

/** Stable same-origin URL — auth via admin cookie, does not expire like Storage signed URLs. */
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

/** Long-lived signed URLs for spreadsheet exports (opened outside the admin session). */
export const EXPORT_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365 * 10;
