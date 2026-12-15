import { createHash, randomBytes } from 'node:crypto';
import { minute, type Row, type Fix } from './model';
import type { TrackingStore } from './store';
import { nextReading } from './automation';

export type Ticket = { replay?:boolean; member: string; expires: number; mode: 'code' | 'session' };
export const mobileKey = (secret: string) => 'mobile:' + createHash('sha256').update(secret).digest('hex');

// Pair indexes allow cheap credential lookup. The board's current hash is the
// authority, so a competing exchange or a stop invalidates the old credential.
function bind(store: TrackingStore, secret: string, ticket: Ticket) {
  const key = mobileKey(secret);
  store.put('pair', key, ticket);
  store.put('stream', 'mobile:' + ticket.member, key);
}

export function issueCode(store: TrackingStore, r: Row, now: number, replay=false) {
  const oldKey = store.get<string>('stream', 'mobile:' + r.id);
  if (oldKey) store.remove('pair', oldKey);
  const code = randomBytes(10).toString('hex').toUpperCase();
  const expires = Math.min(now + 5 * minute, r.end);
  bind(store, code, { member: r.id, expires, replay, mode: 'code' });
  store.audit(r.person, 'mobile pairing requested', r.id);
  return { code, expires };
}

export function mobileAction(
  store: TrackingStore,
  ticket: Ticket,
  key: string,
  now: number,
  action: 'pair' | 'share' | 'stop',
  fix?: Fix,
) {
  const id = ticket.member;
  if (
    ticket.expires <= now ||
    store.get('stream', 'mobile:' + id) !== key ||
    (action === 'pair') !== (ticket.mode === 'code')
  )
    return;
  const r = store.tick(now).find((row) => row.id === id);
  if (!r || r.duty === 'Break' || r.end <= now || r.start > now) return;
  if (!r.background && r.stream) return;
  if (action === 'pair') {
    const token = randomBytes(32).toString('hex');
    store.remove('pair', key);
    bind(store, token, { member: id, replay:ticket.replay, expires: Math.min(ticket.expires, r.end), mode: 'session' });
    return { token, replay:ticket.replay, end: r.end, team: r.space, retention: store.settings().retention };
  }
  if (action === 'stop') {
    store.stopSharing(id);
    store.audit(r.person, 'mobile stopped', id);
    return { stopped: true };
  }
  const until = Math.min(r.end, ticket.expires);
  if (
    !fix ||
    fix.captured < r.start ||
    fix.captured >= until ||
    fix.captured > now + 5000 ||
    fix.captured < now - minute
  )
    return;
  if (r.last?.fix && fix.captured <= r.last.fix.captured) return;
  const settings = store.settings();
  const interval = nextReading(r.last?.fix, fix, settings);
  if (r.background && r.last?.received && now - r.last.received < settings.moving * 1000 - 1000)
    return { interval };
  if (!r.background) {
    store.audit(r.person, 'mobile background consent', id);
    store.put('consent', id, true);
    store.put('stream', id, true);
    if(ticket.replay) {
      store.put('stream','replay:'+id,fix.captured);
      store.audit(r.person,'route playback consent',id);
    }
  }
  // Short renewable grant prevents an abandoned phone session resuming later.
  const expires = Math.min(r.end, now + Math.max(5 * minute, 3 * interval * 1000));
  store.put('stream', 'background:' + id, expires);
  store.put('pair', key, { ...ticket, expires });
  if (r.pending && r.pending.kind !== 'Manual' && !r.pending.inPerson && fix.captured >= r.pending.due)
    store.record(r, r.pending, fix, now);
  store.record(r, store.create(r, 'Foreground', fix.captured), fix, now);
  return { interval };
}
