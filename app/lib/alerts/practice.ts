import {
  coordinate,
  prepare,
  visiblePosition,
  type Coordination,
  photoSchema,
  create,
  change,
  configSchema,
  defaultSettings,
  present,
  type Actor,
  type Board,
  type Contact,
  type Incident,
  type Settings,
  type View,
} from './model';
const space = {
  id: 'hall',
  event: 'AICC',
  name: 'AICC · Hall B',
  active: true,
  shift: 'Practice shift',
  hasLeads: true,
  hasCaptain: true,
  hasSupervisor: true,
};
const gate = { ...space, hasCaptain: false, hasSupervisor: true, id: 'gate', name: 'AICC · North gate' };
export const cast: Actor[] = [
  { id: 'desk', name: 'Hana Demo', role: 'Admin', areas: [space, gate] },
  { id: 'v1', name: 'Abebe Kebede', role: 'Volunteer', areas: [space], code: 'SIM-101' },
  { id: 'captain', name: 'Miki Demo', role: 'Zone captain', areas: [space] },
  { id: 'lead', name: 'Selam Demo', role: 'Supervisor', areas: [space] },
  { id: 'super', name: 'Teddy Demo', role: 'Super admin', areas: [space, gate] },
  { id: 'safe', name: 'Sara Demo', role: 'Safeguarding', areas: [], criticalCloser: true },
  { id: 'safe2', name: 'Dawit Demo', role: 'Safeguarding', areas: [], criticalCloser: true },
  { id: 'med', name: 'Eden Demo', role: 'Medical', areas: [] },
  { id: 'sec', name: 'Meron Demo', role: 'Security', areas: [] },
  { id: 'manager', name: 'Betty Demo', role: 'Incident manager', areas: [] },
  { id: 'gate-lead', name: 'Sam Demo', role: 'Supervisor', areas: [gate] },
  { id: 'v2', name: 'Rahel Demo', role: 'Volunteer', areas: [{ ...gate, active: false, shift: undefined }] },
];
export function practiceDesk() {
  const directory: Contact[] = cast
    .filter((a) =>
      ['Medical', 'Security', 'Safeguarding', 'Admin', 'Super admin', 'Incident manager'].includes(a.role),
    )
    .map(({ id, name, role, criticalCloser }) => ({ id, name, role, criticalCloser }));
  const ops = new Map<string, Coordination>();
  const photos = new Map<string, string>();
  const records = new Map<string, Incident>();
  const settings: Record<string, Settings> = { AICC: defaultSettings };
  let offset = 0;
  const start = Date.now();
  // Closed exercises give the report a comparison period without changing the live queue.
  const archive = [
    ['Long queue', 'Medium'],
    ['Overcrowding', 'High'],
    ['General assistance', 'Normal'],
    ['Registration issue', 'Medium'],
    ['Equipment failure', 'Medium'],
  ];
  const midnight = Math.floor((start + 10800000) / 86400000) * 86400000 - 10800000;
  for (let d = 1; d <= 13; d++) {
    for (let n = 0; n < [0, 4, 2, 6, 3, 5, 2, 1, 4, 2, 3, 2, 1, 2][d]; n++) {
      const north = n === 1 || n === 3;
      const reporter = north ? cast.find((a) => a.id === 'v2')! : cast[1];
      const lead = north ? cast.find((a) => a.id === 'gate-lead')! : cast[3];
      const [category, priority] = archive[n === 0 && d <= 5 ? 0 : (d + n) % archive.length];
      const created = midnight - d * 86400000 + (8 + ((n * 2 + d) % 10)) * 3600000 + ((d * 7) % 60) * 60000;
      let incident = create(
        {
          action: 'Send',
          id: crypto.randomUUID(),
          area: reporter.areas[0].id,
          place: north ? 'North gate' : 'Hall B',
          category,
          priority,
          details: 'Archived practice exercise.',
        },
        reporter,
        defaultSettings,
        directory,
        created,
      );
      function step(actor: Actor, action: string, secs: number, text = '') {
        incident = change(
          incident,
          { action, id: incident.id, revision: incident.revision, text },
          actor,
          directory,
          created + secs * 1000,
        );
      }
      const secs = 24 + ((n * 71 + d * 29) % 350);
      step(lead, 'Escalate', 12);
      step(lead, 'Respond', secs);
      step(lead, 'On scene', secs + 90);
      step(lead, 'Resolve', secs + 180 + d * 30, 'Practice exercise completed');
      step(reporter, 'Issue resolved', secs + 620);
      step(cast[0], 'Close', secs + 690);
      records.set(incident.id, incident);
    }
  }
  const seed = (category: string, priority: string, minutes: number, extra = {}) => {
    const id = crypto.randomUUID();
    records.set(
      id,
      create(
        { action: 'Send', id, category, priority, area: space.id, ...extra },
        cast[1],
        defaultSettings,
        directory,
        start - minutes * 60000,
      ),
    );
  };
  seed('More volunteers needed', 'Medium', 3, {
    place: 'Entrance 2',
    count: 3,
    skills: 'Registration',
    duration: '1 hour',
    details: 'A second check-in desk is opening.',
    point: { lat: 9.0241, lng: 38.8512 },
  });
  seed('Medical emergency', 'Critical', 1, {
    place: 'Welcome desk',
    details: 'Practice only. Medical team requested.',
    point: { lat: 9.0244, lng: 38.8509 },
  });
  seed('Supervisor needed', 'Normal', 2, { place: 'Hall B' });
  return (actor: Actor, body?: Record<string, unknown>): Board => {
    if (body?.action === 'Advance') offset += body.minutes === 15 ? 900000 : 60000;
    const now = Date.now() + offset;
    if (body && ['Position', 'Availability', 'Broadcast'].includes(String(body.action))) {
      const row = coordinate(actor, body, now, records.get(String(body.id)));
      ops.set(row.key, row);
      body = undefined;
    }
    const rows = [...ops.values()];
    const { contacts, availability, notices } = prepare(actor, directory, rows, now);
    if (body?.action === 'Settings' && actor.role === 'Super admin')
      settings.AICC = configSchema.parse(body.settings);
    else if (body?.action === 'Send') {
      const r = create(body, actor, settings.AICC, contacts, now);
      if (!records.has(r.id)) {
        const photo = photoSchema.parse(body.photo);
        if (photo) {
          photos.set(r.id, photo);
          r.hasPhoto = true;
        }
        records.set(r.id, r);
      }
    } else if (body && body.action !== 'Advance') {
      const r = records.get(String(body.id));
      if (!r) throw Error('Unknown incident.');
      records.set(r.id, change(r, body, actor, contacts, now));
    }

    const items: View[] = [];
    for (const r of records.values()) {
      const item = present(r, actor, now);
      if (item)
        items.push({
          ...item,
          position: visiblePosition(r, actor, rows, now),
          practicePhoto: photos.get(item.id),
        });
    }
    return structuredClone({ actor, contacts, availability, notices, settings, items, now });
  };
}
