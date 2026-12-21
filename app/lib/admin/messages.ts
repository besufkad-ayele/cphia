export function errorMessage(payload: { error?: string; message?: string } | null | undefined, fallback: string) {
  if (!payload) return fallback;
  if (payload.error === 'MIGRATION_REQUIRED') return payload.message || 'Apply the latest database migration to use this module.';
  if (payload.error === 'UNAUTHORIZED') return 'Your session expired. Please sign in again.';
  if (payload.error === 'FORBIDDEN') return 'Your role does not include this action.';
  if (payload.error === 'DUPLICATE_EMAIL') return 'That email is already an admin account.';
  if (payload.error === 'WEAK_PASSWORD') return 'Use a password of at least 8 characters.';
  if (payload.error === 'LAST_SUPER_ADMIN') return 'Keep at least one active super admin.';
  if (payload.error === 'ROLE_IN_USE') return 'Reassign people on this role before deleting it.';
  if (payload.error === 'SELF') return 'You cannot remove your own account.';
  if (payload.error === 'NOT_FOUND') return 'That record is no longer available.';
  if (payload.error === 'LOCKED') return payload.message || 'This attendance sheet is locked.';
  if (payload.error === 'NOT_ON_TEAM') return payload.message || 'That volunteer is not on this floor team.';
  if (payload.error === 'NOT_APPROVED') return payload.message || 'Only approved volunteers can be used here.';
  if (payload.error === 'UNKNOWN_CODE') return payload.message || 'No volunteer matches that ID.';
  if (payload.error === 'ALREADY_MARKED') return payload.message || 'Already marked present for this shift.';
  if (payload.message && payload.error !== 'REQUEST_FAILED') return payload.message;
  return fallback;
}

export async function adminFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (init?.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 409 && payload.error === 'TRAINING_WARNING' &&
      input.startsWith('/api/admin/shifts') && typeof init?.body === 'string') {
    const body = JSON.parse(init.body);
    if (!body.trainingReason) {
      const reason = window.prompt(payload.message + ' Enter a reason for the deployment audit.')?.trim();
      if (reason) return adminFetch<T>(input, { ...init, body: JSON.stringify({ ...body, trainingReason: reason }) });
    }
  }
  if (!response.ok) throw new Error(errorMessage(payload, 'Request failed.'));
  return payload as T;
}
