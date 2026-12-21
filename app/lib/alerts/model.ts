import { z } from 'zod';
export const priorities = ['Critical', 'High', 'Medium', 'Normal'] as const;
export type Priority = (typeof priorities)[number];
export type Role =
  | 'Volunteer'
  | 'Zone captain'
  | 'Supervisor'
  | 'Admin'
  | 'Super admin'
  | 'Incident manager'
  | 'Safeguarding'
  | 'Medical'
  | 'Security';
export type Area = {
  id: string;
  event: string;
  name: string;
  active: boolean;
  shift?: string;
  hasLeads: boolean;
  hasCaptain?: boolean;
  hasSupervisor?: boolean;
};
export type Actor = {
  id: string;
  name: string;
  role: Role;
  areas: Area[];
  assigned?: Set<string>;
  phone?: string;
  code?: string;
  criticalCloser?: boolean;
};
export const availability = ['Available', 'Busy', 'Off duty', 'Unavailable'] as const;
export type Availability = (typeof availability)[number];
export type Contact = Pick<Actor, 'id' | 'role' | 'name' | 'criticalCloser'> & {
  availability?: Availability;
};
export const categories: Record<Priority, string[]> = {
  Critical: [
    'Medical emergency',
    'Security threat',
    'Fire or smoke',
    'Physical violence',
    'Sexual assault',
    'Dangerous overcrowding',
    'Serious accident',
    'Immediate danger',
  ],
  High: [
    'Sexual harassment',
    'Verbal abuse',
    'Missing person',
    'Suspicious activity',
    'Aggressive attendee',
    'Overcrowding',
    'Blocked entrance or exit',
    'Accessibility assistance',
  ],
  Medium: [
    'More volunteers needed',
    'Replacement needed',
    'Long queue',
    'Transport problem',
    'Equipment failure',
    'Registration issue',
    'Supply shortage',
    'Translation needed',
    'Lost and found',
  ],
  Normal: [
    'Zone captain needed',
    'Supervisor needed',
    'Come to my location',
    'Call me',
    'Request a break',
    'Permission to leave',
    'General assistance',
    'Other issue',
  ],
};
export const configSchema = z
  .object({
    procedure: z.string().trim().max(600).optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[+0-9 ()-]*$/),
    extra: z
      .array(z.object({ label: z.string().trim().min(1).max(65), priority: z.enum(priorities) }))
      .max(30),
  })
  .refine((s) => {
    const names = [...Object.values(categories).flat(), ...s.extra.map((x) => x.label)].map((label) =>
      label.toLowerCase(),
    );
    return new Set(names).size === names.length;
  }, 'Choose distinct category names.');
export type Settings = z.infer<typeof configSchema>;
export const defaultSettings: Settings = { phone: '', extra: [] };
export function options(settings: Settings) {
  return [
    ...priorities.flatMap((priority) => categories[priority].map((label) => ({ priority, label }))),
    ...settings.extra,
  ];
}
export const sensitive = (label: string) => ['Sexual harassment', 'Sexual assault'].includes(label);
export const isLead = (role: Role) => role === 'Zone captain' || role === 'Supervisor';
export const management = (role: Role) => role === 'Admin' || role === 'Super admin';
export const actions = [
  'Acknowledge',
  'Respond',
  'On scene',
  'Resolve',
  'Close',
  'Close with override',
  'Hand over',
  'Issue resolved',
  'Issue still exists',
  'Reopen',
  'Cancel',
  'Escalate',
  'Assign',
  'Message',
  'Internal note',
  'Request backup',
  'Allocate',
] as const;
export type Action = (typeof actions)[number];
export const photoSchema = z
  .string()
  .max(400000)
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)
  .optional();
const routes = ['Both leads', 'Zone captain', 'Supervisor', 'Management', 'Admin', 'Super admin'] as const;
export type Recipient = (typeof routes)[number];
export function recipients(role: Role, space: Area, priority: Priority): Recipient[] {
  // A captain reports up to their own supervisor first. Critical reports reach admins at once too.
  if (role === 'Zone captain' && space.hasSupervisor === true) return ['Supervisor'];
  if (isLead(role) && priority !== 'Critical') return ['Management', 'Admin', 'Super admin'];
  if (role !== 'Volunteer' || !space.hasLeads) return ['Management'];
  if (space.hasCaptain === false) return ['Supervisor'];
  if (space.hasSupervisor === false) return ['Zone captain'];
  return priority === 'Critical' ? ['Both leads'] : ['Both leads', 'Zone captain', 'Supervisor'];
}
export const recipientLabels: Record<Recipient, string> = {
  'Both leads': 'Zone captains and supervisors',
  'Zone captain': 'Zone captains',
  Supervisor: 'Supervisors',
  Management: 'Admins and super admins',
  Admin: 'Admins',
  'Super admin': 'Super admins',
};
export const createSchema = z.object({
  recipient: z.enum(routes).optional(),
  action: z.literal('Send'),
  id: z.string().uuid(),
  area: z.string().min(1).max(80),
  category: z.string().min(1).max(65),
  priority: z.enum(priorities),
  details: z.string().trim().max(3000).default(''),
  place: z.string().trim().max(180).default(''),
  point: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  confidential: z.boolean().default(false),
  officer: z.string().max(50).optional(),
  anonymous: z.literal(false).optional(),
  direct: z.boolean().default(false),
  callback: z.boolean().default(false),
  count: z.number().int().min(1).max(500).optional(),
  duration: z.string().max(60).optional(),
  skills: z.string().max(100).optional(),
});
export const updateSchema = z.object({
  action: z.enum(actions),
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  text: z.string().trim().max(2000).default(''),
  target: z.string().max(50).optional(),
  count: z.number().int().min(1).max(500).optional(),
});
export type Update = z.infer<typeof updateSchema>;
export type Status =
  | 'Submitted'
  | 'Acknowledged'
  | 'Responding'
  | 'On scene'
  | 'Resolved'
  | 'Closed'
  | 'Cancelled';
export type Entry = { at: number; by: string; action: string; text: string; internal?: boolean };
export type Incident = Omit<z.infer<typeof createSchema>, 'action' | 'area'> & {
  hasPhoto?: boolean;
  area: Area;
  created: number;
  revision: number;
  reporter: string;
  name: string;
  phone?: string;
  code?: string;
  source: Role;
  status: Status;
  owner?: Contact;
  timeline: Entry[];
  managementExpanded?: boolean;
  tier?: number;
  escalated?: number;
  assigned: number;
  ack?: number;
  resolved?: number;
  confirmedAt?: number;
  cycle: number;
  specialist?: Role;
  /** Set once the supervisor has joined an alert sent to zone captains. */
  supervised?: boolean;
};
export type View = Incident & {
  position?: Position;
  canShare?: boolean;
  practicePhoto?: string;
  allowed: Action[];
};
export type Board = {
  notices?: Notice[];
  availability?: Availability;
  delivery?: { connected: boolean; enabled: boolean };
  now: number;
  actor: Actor;
  items: View[];
  settings: Record<string, Settings>;
  contacts: Contact[];
};
export function incidentTab(i: Incident) {
  if (i.confidential) return 'Confidential';
  if (i.status === 'Resolved') return 'Pending Closure';
  return open(i) ? 'Active Alerts' : 'History';
}
export function alertSummary(items: View[], portal = false) {
  const pending = items.filter(
    (i) => i.status === 'Submitted' && (portal || i.allowed.includes('Acknowledge')),
  );
  return { pending: pending.length, privatePending: pending.some((i) => i.confidential) };
}
export function open(i: Incident) {
  return !['Cancelled', 'Closed', 'Resolved'].includes(i.status);
}
export function ref(i: Incident) {
  return 'ALT-' + i.id.slice(0, 8).toUpperCase();
}
export const confirmationWait = 15 * 60000;
export function overdue(i: Incident, now: number) {
  return (
    !i.confidential &&
    i.status === 'Resolved' &&
    !i.confirmedAt &&
    i.resolved !== undefined &&
    now >= i.resolved + confirmationWait
  );
}
export const responseMinutes: Record<Priority, number> = { Critical: 1, High: 1, Medium: 5, Normal: 10 };
/** When the supervisor joins an unanswered alert that a volunteer sent to zone captains. */
export const supervisorMinutes: Record<Priority, number> = { Critical: 0, High: 0.5, Medium: 2, Normal: 5 };
export function deadline(i: Incident) {
  if (i.confidential) return;
  if (i.status === 'Resolved' && !i.confirmedAt && i.resolved !== undefined)
    return i.resolved + confirmationWait;
  if (i.status === 'Submitted') return i.cycle + responseMinutes[i.priority] * 60000;
}
export function duplicates(i: Incident, items: Incident[]) {
  if (i.confidential || !open(i)) return [];
  return items.filter(
    (r) =>
      !r.confidential &&
      open(r) &&
      r.id !== i.id &&
      r.area.event === i.area.event &&
      r.area.id === i.area.id &&
      r.category === i.category &&
      Math.abs(r.created - i.created) <= 900000,
  );
}
function waited(i: Incident, now: number) {
  return (now - (i.ack ?? i.cycle)) / 60000 - (i.ack ? 4 : 0);
}
/** The chain is captain, then supervisor, then admins, then super admin. */
export function supervisorJoined(i: Incident, now: number) {
  if (i.source !== 'Volunteer' || i.recipient !== 'Zone captain' || i.area.hasSupervisor === false) return false;
  if (i.supervised || i.escalated || stage(i, now) >= 1) return true;
  return open(i) && waited(i, now) >= supervisorMinutes[i.priority];
}
function elapsedTier(i: Incident, now: number) {
  if (!open(i)) return 0;
  const first = responseMinutes[i.priority],
    second = { Critical: 1, High: 3, Medium: 10, Normal: 20 }[i.priority];
  const elapsed = waited(i, now);
  return elapsed >= second ? 2 : elapsed >= first ? 1 : 0;
}
export function stage(i: Incident, now: number) {
  if (i.confidential) return 0;
  const initial =
    overdue(i, now) ||
    i.direct ||
    i.escalated ||
    (isLead(i.source) && !(i.source === 'Zone captain' && i.recipient === 'Supervisor' && i.priority !== 'Critical')) ||
    management(i.source) ||
    !i.area.hasLeads ||
    (i.priority === 'Critical' && i.status === 'Resolved')
      ? 2
      : 0;
  if (initial || !open(i)) return Math.max(initial, i.tier ?? 0);
  return Math.max(i.tier ?? 0, elapsedTier(i, now));
}
export function canWork(i: Incident, a: Actor, now: number) {
  if (i.reporter === a.id) return false;
  if (i.confidential) return a.role === 'Safeguarding' && i.officer === a.id;
  if (a.assigned && i.source === 'Volunteer' && !a.assigned.has(i.area.id + ':' + i.reporter)) return false;
  if (isLead(a.role)) {
    if (!a.areas.some((t) => t.id === i.area.id && t.event === i.area.event)) return false;
    if (i.source === 'Zone captain') return a.role === 'Supervisor' && i.recipient === 'Supervisor';
    return (
      i.source === 'Volunteer' &&
      (!i.recipient ||
        i.recipient === 'Both leads' ||
        i.recipient === a.role ||
        (a.role === 'Supervisor' && supervisorJoined(i, now)))
    );
  }
  if (management(a.role) || a.role === 'Incident manager') {
    if (
      isLead(i.source) &&
      (i.recipient === 'Admin' || i.recipient === 'Super admin') &&
      !i.escalated &&
      i.owner?.id !== a.id &&
      i.recipient !== a.role &&
      !overdue(i, now) &&
      elapsedTier(i, now) < 2 &&
      !i.managementExpanded
    )
      return false;
    return stage(i, now) >= (a.role === 'Super admin' ? 2 : 1) || (!!i.owner && i.owner.id === a.id);
  }
  return (a.role === 'Medical' || a.role === 'Security') && i.owner?.id === a.id && i.owner.role === a.role;
}
export function allowed(i: Incident, a: Actor, now: number): Action[] {
  const own = i.reporter === a.id;
  const staff = canWork(i, a, now);
  if (!own && !staff) return [];
  if (i.status === 'Cancelled') return [];
  if (i.status === 'Closed') return ['Reopen'];
  const list: Action[] = ['Message'];
  if (i.status === 'Resolved') {
    if (own && !i.confirmedAt) list.push('Issue resolved', 'Issue still exists');
    else list.push('Reopen');
  }
  if (own && open(i)) list.push('Cancel');
  if (!staff) return list;
  list.push('Internal note');
  const manager = management(a.role) || a.role === 'Incident manager' || a.role === 'Safeguarding';
  if (i.status === 'Resolved') {
    if (
      i.confirmedAt &&
      (i.priority !== 'Critical' ||
        management(a.role) ||
        a.role === 'Incident manager' ||
        (a.role === 'Safeguarding' && a.criticalCloser))
    )
      list.push('Close');
    if (overdue(i, now) && management(a.role)) list.push('Close with override');
    return list;
  }
  if (i.status === 'Submitted') list.push('Acknowledge');
  if (!i.owner || i.owner.id === a.id || manager) {
    if ((!i.owner || i.owner.id === a.id) && ['Submitted', 'Acknowledged'].includes(i.status))
      list.push('Respond');
    if (i.status === 'Responding' && i.owner?.id === a.id) list.push('On scene');
    if (i.status !== 'Submitted') list.push('Resolve');
  }
  if (!i.confidential) {
    if (stage(i, now) < 2 || ((i.recipient === 'Admin' || i.recipient === 'Super admin') && !i.escalated))
      list.push('Escalate');
    list.push('Request backup');
    if (manager) {
      list.push(i.owner ? 'Hand over' : 'Assign');
      if (i.count && i.assigned < i.count) list.push('Allocate');
    }
  }
  return list;
}
export function present(i: Incident, a: Actor, now: number): View | null {
  const staff = canWork(i, a, now);
  if (!staff && i.reporter !== a.id) return null;
  const v = structuredClone(i);
  if (!staff) {
    v.timeline = v.timeline.filter((t) => !t.internal);
    delete v.officer;
    delete v.phone;
    delete v.code;
  }
  if (v.owner) v.owner.id = '';
  v.reporter = '';
  return {
    ...v,
    canShare: !i.confidential && staff && i.owner?.id === a.id && i.status === 'Responding',
    allowed: allowed(i, a, now),
  };
}
export function create(
  input: unknown,
  a: Actor,
  settings: Settings,
  contacts: Contact[],
  now: number,
): Incident {
  const { action, area, ...b } = createSchema.parse(input);
  const space = a.areas.find((s) => s.id === area);
  const type = options(settings).find((o) => o.label === b.category);
  if (!space || !type) throw Error('Choose a valid event space and category.');
  if (priorities.indexOf(b.priority) > priorities.indexOf(type.priority))
    throw Error('Priority below category minimum.');
  b.confidential = b.confidential || sensitive(b.category);
  if (!b.confidential && !b.point && !b.place) throw Error('Enter a location or share GPS.');
  if (b.direct && b.priority !== 'Critical')
    throw Error('Choose critical priority to notify management directly.');
  if (b.confidential) {
    if (
      !contacts.some(
        (c) =>
          c.id === b.officer &&
          c.role === 'Safeguarding' &&
          c.id !== a.id &&
          (b.priority !== 'Critical' || c.criticalCloser),
      )
    )
      throw Error('Choose a trusted safeguarding officer. No report was sent.');
    b.direct = false;
    delete b.recipient;
  } else {
    delete b.officer;
    const choices = recipients(a.role, space, b.priority);
    if (b.recipient && !choices.includes(b.recipient))
      throw Error('Choose an available recipient for this space and priority.');
    b.recipient ??= choices[0];
  }
  if (b.category === 'More volunteers needed' && !b.count)
    throw Error('Enter the number of volunteers needed.');
  const name = a.name;
  const specialist: Role | undefined =
    b.category === 'Medical emergency'
      ? 'Medical'
      : ['Security threat', 'Physical violence'].includes(b.category)
        ? 'Security'
        : undefined;
  if (b.category !== 'More volunteers needed') {
    delete b.count;
    delete b.skills;
    delete b.duration;
  }
  const responder =
    !b.confidential && specialist
      ? contacts.find((c) => c.role === specialist && c.id !== a.id && available(c))
      : undefined;
  return {
    ...b,
    area: space,
    created: now,
    cycle: now,
    revision: 1,
    reporter: a.id,
    name,
    source: a.role,
    phone: a.phone,
    code: a.code,
    status: 'Submitted',
    assigned: 0,
    owner: responder,
    specialist,
    timeline: [{ at: now, by: name, action: 'Submitted', text: '' }],
  };
}
export function change(i: Incident, input: unknown, a: Actor, contacts: Contact[], now: number): Incident {
  const b = updateSchema.parse(input);
  if (!canWork(i, a, now) && i.reporter !== a.id) throw Error('Action unavailable.');
  if (b.revision !== i.revision || b.id !== i.id) throw Error('Incident changed. Refresh and try again.');
  if (!allowed(i, a, now).includes(b.action)) throw Error('Action unavailable.');
  const r = structuredClone(i);
  const by = a.name;
  const entry: Entry = {
    at: now,
    by,
    action: b.action,
    text: b.text,
    internal: b.action === 'Internal note',
  };
  if (['Cancel', 'Resolve', 'Internal note', 'Message', 'Reopen'].includes(b.action) && !b.text)
    throw Error('Add a message or reason.');
  switch (b.action) {
    case 'Acknowledge':
      r.status = 'Acknowledged';
      r.ack = now;
      break;
    case 'Respond':
      r.status = 'Responding';
      r.ack ??= now;
      r.owner = { id: a.id, name: a.name, role: a.role };
      break;
    case 'On scene':
      r.status = 'On scene';
      break;
    case 'Resolve':
      r.status = 'Resolved';
      r.resolved = now;
      break;
    case 'Issue resolved':
      r.confirmedAt = now;
      break;
    case 'Close with override':
      if (!b.text) throw Error('Add the reason the reporter could not be reached.');
      r.status = 'Closed';
      break;
    case 'Close':
      r.status = 'Closed';
      break;
    case 'Issue still exists':
    case 'Reopen':
      delete r.confirmedAt;
      r.status = 'Submitted';
      r.cycle = now;
      delete r.ack;
      delete r.resolved;
      break;
    case 'Cancel':
      r.status = 'Cancelled';
      break;
    case 'Request backup':
    case 'Escalate':
      r.escalated = now;
      break;
    case 'Hand over':
    case 'Assign': {
      const target = contacts.find(
        (c) => c.id === b.target && c.role !== 'Safeguarding' && c.id !== r.reporter,
      );
      if (!target || !available(target) || target.id === i.owner?.id)
        throw Error('Choose an available responder.');
      if (b.action === 'Hand over' && !b.text) throw Error('Add a handover note.');
      r.status = 'Submitted';
      r.cycle = now;
      delete r.ack;
      r.owner = target;
      entry.text = (i.owner ? i.owner.name + ' → ' : '') + target.name + ' · ' + b.text;
      break;
    }
    case 'Allocate':
      if (!b.count || r.assigned + b.count > (r.count ?? 0)) throw Error('Check the requested number.');
      r.assigned += b.count;
      entry.text = b.count + ' assigned · ' + b.text;
      break;
  }
  if (
    isLead(i.source) &&
    (i.recipient === 'Admin' || i.recipient === 'Super admin') &&
    (overdue(i, now) || elapsedTier(i, now) === 2)
  )
    r.managementExpanded = true;
  r.tier = stage(i, now);
  if (supervisorJoined(i, now)) r.supervised = true;
  r.timeline.push(entry);
  r.revision++;
  return r;
}

export function available(c: Contact) {
  return !c.availability || c.availability === 'Available';
}
export type Notice = {
  event: string;
  area?: string;
  emergency: boolean;
  message: string;
  by: string;
  at: number;
  until: number;
};
export type Position = { lat: number; lng: number; at: number };
export type Coordination = {
  key: string;
  value:
    | { kind: 'notice'; notice: Notice }
    | { kind: 'duty'; status: Availability }
    | { kind: 'position'; responder: string; cycle: number; point: Position | null };
};
export function coordinate(
  actor: Actor,
  input: Record<string, unknown>,
  now: number,
  i?: Incident,
): Coordination {
  if (input.action === 'Availability' && actor.role !== 'Volunteer' && actor.role !== 'Safeguarding') {
    return {
      key: 'duty:' + actor.id,
      value: { kind: 'duty', status: z.enum(availability).parse(input.status) },
    };
  }
  if (
    input.action === 'Position' &&
    i &&
    !i.confidential &&
    i.id === input.id &&
    i.owner?.id === actor.id &&
    canWork(i, actor, now) &&
    i.status === 'Responding' &&
    input.cycle === i.cycle
  ) {
    const point =
      input.point === null
        ? null
        : {
            ...z
              .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
              .parse(input.point),
            at: now,
          };
    return {
      key: 'position:' + i.id,
      value: { kind: 'position', responder: actor.id, cycle: i.cycle, point },
    };
  }
  if (input.action === 'Broadcast' && management(actor.role)) {
    const area = actor.areas.find((t) => t.id === input.area);
    const emergency = input.emergency === true;
    if (!area || (emergency && actor.role !== 'Super admin')) throw Error('Action unavailable.');
    const message = input.end === true ? '' : z.string().trim().min(1).max(420).parse(input.message);
    const notice = {
      event: area.event,
      area: emergency ? undefined : area.id,
      emergency,
      message,
      at: now,
      until: message ? now + 30 * 60000 : now,
      by: actor.name,
    };
    return {
      key: emergency ? 'emergency:' + area.event : 'broadcast:' + area.id,
      value: { kind: 'notice', notice },
    };
  }
  throw Error('Action unavailable.');
}
export function prepare(actor: Actor, contacts: Contact[], rows: Coordination[], now: number) {
  const statuses = new Map<string, Availability>();
  const notices: Notice[] = [];
  for (const { key, value } of rows) {
    if (value.kind === 'duty') statuses.set(key, value.status);
    if (
      value.kind === 'notice' &&
      value.notice.until > now &&
      actor.areas.some(
        (t) => t.event === value.notice.event && (!value.notice.area || t.id === value.notice.area),
      )
    )
      notices.push(value.notice);
  }
  return {
    contacts: contacts.map((c) => ({ ...c, availability: statuses.get('duty:' + c.id) ?? 'Available' })),
    availability: statuses.get('duty:' + actor.id) ?? 'Available',
    notices,
  };
}
export function visiblePosition(i: Incident, a: Actor, rows: Coordination[], now: number) {
  if (i.confidential || i.status !== 'Responding' || !canWork(i, a, now)) return;
  const pos = rows.find((r) => r.key === 'position:' + i.id)?.value;
  if (
    pos?.kind === 'position' &&
    pos.responder === i.owner?.id &&
    pos.cycle === i.cycle &&
    pos.point &&
    now - pos.point.at < 45000
  )
    return pos.point;
}

export type Rung = { role: Role; label: string; state: 'now' | 'next' | 'later'; at?: number };
const rungLabels: Partial<Record<Role, string>> = {
  'Zone captain': 'Zone captains',
  Supervisor: 'Supervisors',
  Admin: 'Admins',
  'Super admin': 'Super admin',
};
/**
 * Who has an open alert now, and who joins next and when. It asks the same rule the server
 * uses (canWork), so the ladder can never promise something the inbox will not do.
 */
export function ladder(i: Incident, now: number): Rung[] {
  if (i.confidential || !open(i)) return [];
  const roles: Role[] =
    i.source === 'Volunteer'
      ? ['Zone captain', 'Supervisor', 'Admin', 'Super admin']
      : i.source === 'Zone captain'
        ? ['Supervisor', 'Admin', 'Super admin']
        : ['Admin', 'Super admin'];
  const base = i.ack !== undefined ? i.ack + 4 * 60000 : i.cycle;
  const times = [0.5, 1, 2, 3, 5, 10, 20]
    .map((m) => base + m * 60000)
    .filter((t) => t > now);
  const rungs: Rung[] = [];
  for (const role of roles) {
    const probe: Actor = { id: 'probe:' + role, name: '', role, areas: [i.area] };
    if (canWork(i, probe, now)) rungs.push({ role, label: rungLabels[role]!, state: 'now' });
    else {
      const at = times.find((t) => canWork(i, probe, t));
      if (at !== undefined) rungs.push({ role, label: rungLabels[role]!, state: 'later', at });
    }
  }
  const first = rungs.filter((r) => r.state === 'later').sort((a, b) => a.at! - b.at!)[0];
  if (first) first.state = 'next';
  return rungs;
}

const reporterSteps: Record<string, string> = { Acknowledged: 'Acknowledge', Responding: 'Respond', Resolved: 'Resolve' };
/** The push a reporter gets when their alert moves on. Names only; never the details. */
export function reporterNotice(i: Incident, now: number) {
  const step = reporterSteps[i.status];
  if (!step || (i.status === 'Resolved' && i.confirmedAt)) return;
  const entry = [...i.timeline].reverse().find((t) => t.action === step);
  // Only fresh changes: turning the feature on must not replay old alerts.
  if (!entry || now - entry.at > 10 * 60000) return;
  const text = i.confidential
    ? 'Your private report has an update. Open the CPHIA app.'
    : i.status === 'Acknowledged'
      ? entry.by + ' acknowledged your alert ' + ref(i) + '.'
      : i.status === 'Responding'
        ? (i.owner?.name || entry.by) + ' is on the way for your alert ' + ref(i) + '.'
        : 'Your alert ' + ref(i) + ' is marked fixed. Please confirm in the app.';
  return {
    person: i.reporter,
    id: 'reporter:' + i.id + ':' + i.status + ':' + i.cycle,
    text,
  };
}
