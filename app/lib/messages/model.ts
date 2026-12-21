import { z } from 'zod';

// Who may message whom follows the chain of command, and is always worked out on the server.
export const audienceRoles = ['Volunteers', 'Zone captains', 'Supervisors'] as const;
export type AudienceRole = (typeof audienceRoles)[number];
export type SenderKind = 'admin' | 'supervisor' | 'captain';

export function senderKind(s: { role: string; roleKey: string; permissions: string[] }): SenderKind | null {
  const scoped = s.role !== 'super_admin' && ['supervisor', 'co_supervisor', 'zone_captain', 'co_zone_captain'].includes(s.roleKey);
  if (scoped) return s.roleKey.includes('captain') ? 'captain' : 'supervisor';
  if (s.role === 'super_admin' || s.permissions.includes('broadcasts.send')) return 'admin';
  return null;
}

export const rolesFor: Record<SenderKind, AudienceRole[]> = {
  captain: ['Volunteers'],
  supervisor: ['Volunteers', 'Zone captains'],
  admin: ['Volunteers', 'Zone captains', 'Supervisors'],
};

export const senderTitle: Record<SenderKind, string> = {
  captain: 'Zone captain',
  supervisor: 'Supervisor',
  admin: 'Event desk',
};

const id = z.string().uuid();
export const messageInput = z.discriminatedUnion('action', [
  z.object({
    action: z.enum(['send', 'preview']),
    body: z.string().trim().max(1000).default(''),
    roles: z.array(z.enum(audienceRoles)).min(1).max(3),
    teams: z.array(id).max(200).default([]),
    event: id.optional(),
  }),
  z.object({ action: z.literal('read'), ids: z.array(id).min(1).max(50) }),
]);
export type MessageInput = z.infer<typeof messageInput>;

export type InboxItem = {
  id: string;
  body: string;
  from: string;
  role: string;
  at: string;
  read: boolean;
};
export type SentItem = { id: string; body: string; at: string; audience: string; total: number; seen: number };

export function audienceLabel(a: { roles: AudienceRole[]; teams: string[]; event?: string }, teamNames: Map<string, string>) {
  const where = a.teams.length
    ? a.teams.length === 1
      ? teamNames.get(a.teams[0]) || '1 team'
      : a.teams.length + ' teams'
    : a.event
      ? 'Whole event'
      : 'All my teams';
  return a.roles.join(', ') + ' · ' + where;
}

/** One person, one copy, never the sender. */
export function uniqueRecipients(people: string[], sender: string) {
  return [...new Set(people)].filter((p) => p !== sender && /^[va]:[0-9a-f-]{36}$/.test(p));
}
