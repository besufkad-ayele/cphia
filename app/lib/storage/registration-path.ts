import { createHash, randomUUID } from 'node:crypto';

// Objects are immutable. Never use a client-supplied path as a write destination.
function scope(owner: string, application: string, slot: string) {
  return createHash('sha256')
    .update(JSON.stringify([owner, application, slot]))
    .digest('hex');
}

export function registrationPath(owner: string, application: string, slot: string) {
  return 'registration/' + scope(owner, application, slot) + '/' + randomUUID() + '.bin';
}

export function matchesRegistrationPath(path: string, owner: string, application: string, slot: string) {
  const prefix = 'registration/' + scope(owner, application, slot) + '/';
  return (
    path.startsWith(prefix) &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(jpg|pdf)$/.test(path.slice(prefix.length))
  );
}
