import { coverage, monitoring, outsideStart } from './automation';
import { isDeepStrictEqual } from 'node:util';
import { teamCenter, participantPoint, venueName, sampleRadius } from './venue';
import { DatabaseSync } from 'node:sqlite';
import { checkZones } from './zones';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  defaults,
  complete,
  minute,
  makeCheck,
  state,
  nextDue,
  evaluate,
  type Zone,
  type Settings,
  type Member,
  type Check,
  type Row,
  type Fix, type TrailPoint,
} from './model';

export const sample = process.env.TRACKING_MODE === 'sample' && process.env.NODE_ENV === 'development';
export const enabled = sample || process.env.TRACKING_MODE === 'live';
export function openStore() {
  if (!sample) throw Error('SQLite is restricted to practice mode');
  mkdirSync('.tracking', { recursive: true, mode: 0o700 });
  const db = new DatabaseSync('.tracking/sample.sqlite');
  db.exec(`pragma busy_timeout=3000; pragma secure_delete=on;
 create table if not exists entries(kind text,key text,value text,updated integer,primary key(kind,key));
 create index if not exists entries_age on entries(updated);`);
  return db;
}
// Shared domain operations. Live requests stage edits in a short-lived snapshot.
export abstract class TrackingStore {
  abstract entries<T>(kind: string): [string, T][];
  abstract get<T>(kind: string, key: string): T | undefined;
  protected abstract write(kind: string, key: string, value?: unknown): void;
  abstract transaction<T>(fn: () => T): T;
  protected abstract prune(cutoff: number): void;
  all<T>(kind: string): T[] {
    return this.entries<T>(kind).map(([, value]) => value);
  }
  private changed(kind: string) {
    if (['check', 'consent', 'zone', 'stream', 'member'].includes(kind))
      this.write('config', 'board-revision', randomUUID());
  }
  put(kind: string, key: string, value: unknown) {
    if (kind === 'member' && isDeepStrictEqual(this.get(kind, key), JSON.parse(JSON.stringify(value))))
      return;
    this.changed(kind);
    this.write(kind, key, value);
  }
  remove(kind: string, key: string) {
    this.changed(kind);
    this.write(kind, key);
  }
  audit(actor: string, action: string, scope: string) {
    this.put('audit', randomUUID(), { actor, action, scope, at: Date.now() });
  }
  settings() {
    return { ...defaults, ...this.get<Settings>('config', 'settings') };
  }
  members() {
    return this.all<Member>('member');
  }
  save(c: Check) {
    this.put('check', c.id, c);
  }
  create(m: Member, kind: Check['kind'], due: number) {
    const c = makeCheck(m.id, kind, due, this.settings());
    if (!this.get('check', c.id)) this.save(c);
    return c;
  }
  seed(now: number) {
    if (!sample) return;
    // Move the initial simulation only. Keep settings, user-drawn zones and prior history.
    if (!this.get('config', 'aicc-v1')) {
      const roster = this.members().filter((m) => m.end > now && m.id.startsWith('sample-'));
      for (const team of ['gate', 'hall']) {
        const previous = this.get<Zone>('zone', team);
        if (previous)
          this.put('zone', team, { ...previous, points: [teamCenter(team)], radius: sampleRadius });
      }
      for (const m of roster) {
        this.put('member', m.id, { ...m, venue: venueName });
        for (const c of this.all<Check>('check')) {
          if (c.member !== m.id || !c.fix) continue;
          const fix = { ...c.fix, ...participantPoint(m.person, m.team, c.result === 'Outside') };
          this.save({
            ...c,
            fix,
            ...evaluate(
              fix,
              checkZones(this.all<Zone>('zone'), m.team, now),
              this.settings().accuracy,
            ),
          });
        }
      }
      this.put('config', 'aicc-v1', true);
    }
    if (this.members().some((m) => m.end > now)) return;
    const start = Math.floor(now / minute) * minute - 155 * minute;
    for (const [i, name] of [
      'Hana T.',
      'Dawit K.',
      'Liya B.',
      'Samuel A.',
      'Mimi D.',
      'Eden Y.',
      'Abel G.',
      'Sara M.',
    ].entries()) {
      const space = i < 5 ? 'Welcome desk' : 'Guest services',
        team = i < 5 ? 'gate' : 'hall';
      const id = 'sample-' + start + '-' + i;
      const m: Member = {
        id,
        person: 'sample-' + i,
        name,
        code: 'DEMO-' + (101 + i),
        role: i === 1 || i === 5 ? 'Supervisor' : i === 2 || i === 6 ? 'Zone captain' : 'Volunteer',
        team,
        space,
        sector: i < 5 ? 'Protocol' : 'Logistics',
        shift: 'Day shift',
        venue: venueName,
        start,
        end: start + 600 * minute,
        duty: 'On duty',
      };
      this.put('member', id, m);
      const { lat, lng } = participantPoint(m.person, m.team, i === 3);
      if (!this.get('config', 'seeded'))
        this.put('zone', team, {
          team,
          id: team,
          name: space,
          points: [teamCenter(team)],
          radius: sampleRadius,
        });
      const c = this.create(m, 'Initial', start);
      this.record(m, c, { lat, lng, accuracy: 15, captured: start }, start);
      const due = i === 4 ? now - 7 * minute : i === 7 ? now - 22 * minute : start + 120 * minute;
      const check = this.create(m, i === 4 || i === 7 ? 'Manual' : 'Scheduled', due);
      if (![4, 6, 7].includes(i))
        this.record(m, check, { lat, lng, accuracy: 18, captured: due + minute }, due + minute);
    }
    this.put('config', 'seeded', true);
  }
  playback(id:string, now:number) {
    if (this.get('consent',id) === false) return [];
    const cutoff = now - Math.min(this.settings().retention, 7) * 86400000;
    // Compare consent changes with server receipt times, independent of the phone clock.
    const hiddenThrough = this.get<number>('stream', 'hidden:' + id) ?? 0;
    return this.all<TrailPoint>('trail').filter(p =>
      p.member === id && (p.received ?? p.captured) > hiddenThrough &&
      p.captured > cutoff && p.captured <= now)
      .sort((a,b)=>a.captured-b.captured);
  }
  record(m: Member, c: Check, f: Fix, now: number) {
    if (
      now < m.start ||
      now >= m.end ||
      m.duty === 'Checked out' ||
      m.duty === 'Break' ||
      c.member !== m.id ||
      complete(c) ||
      f.captured < c.due ||
      f.captured > now + 5000 ||
      now - f.captured > 5 * minute
    )
      throw Error('Expired or duplicate reading');
    const zones = checkZones(this.all<Zone>('zone'), m.team, now);
    const verdict = evaluate(f, zones, this.settings().accuracy);
    const prior = this.get<string>('previous', m.id);
    const previous = prior ? this.get<Check>('check', prior) : undefined;
    const epoch = JSON.stringify(zones.map(z => [z.id, z.version || 0]).sort());
    const outside = c.kind === 'Foreground' && verdict.result === 'Outside' && m.duty === 'On duty';
    const updated = {
      epoch: outside ? epoch : undefined,
      outsideSince: outside ? outsideStart(previous, f, this.settings(), epoch) : undefined,
      ...c,
      inPerson: undefined,
      ...verdict,
      fix: f,
      received: now,
      delayed: now - f.captured > minute,
    };
    if (c.kind === 'Foreground') {
      const segment = this.get<number>('stream','replay:'+m.id);
      if (segment && f.captured >= segment && f.accuracy <= this.settings().accuracy && verdict.result !== 'Uncertain') {
        this.put('trail',c.id,{...f, received:now, member:m.id, segment, result:verdict.result});
      }
      if (prior) this.remove('check', prior);
      this.put('previous', m.id, c.id);
    }
    if (c.kind !== 'Foreground' && previous?.outsideSince && verdict.result !== 'Outside')
      this.save({ ...previous, outsideSince: undefined, epoch: undefined });
    const current = this.get<Member>('member', m.id);
    if (current) {
      const stats = { insideMs: 0, readings: 0, departures: 0, breaks: 0, ...current.stats };
      const s = this.settings();
      const gap = f.captured - (stats.lastInside ?? 0);
      if (c.kind === 'Foreground' && verdict.result === 'Inside' && current.duty === 'On duty') {
        if (stats.lastInside && gap > 0 && gap < s.stale * minute) stats.insideMs += gap;
        stats.lastInside = f.captured;
      } else if (verdict.result !== 'Inside') stats.lastInside = undefined;
      if (updated.outsideSince && f.captured - updated.outsideSince >= s.grace * minute &&
          (previous?.fix?.captured ?? 0) - updated.outsideSince < s.grace * minute) stats.departures++;
      if (stats.lastReading !== f.captured) stats.readings++;
      stats.lastReading = f.captured;
      this.put('member', m.id, { ...current, stats });
    }
    this.save(updated);
    return updated;
  }
  stopSharing(id: string) {
    this.remove('stream','replay:'+id);
    this.remove('stream', id);
    const key = this.get<string>('stream','mobile:'+id);
    if (key) {
      this.remove('pair',key);
      this.remove('stream','mobile:'+id);
      this.remove('stream','background:'+id);
    }
    const member = this.get<Member>('member', id);
    if (member?.stats) this.put('member', id, { ...member, stats: { ...member.stats, lastInside: undefined } });
    const prev = this.get<string>('previous', id);
    const last = prev && this.get<Check>('check', prev);
    if (last) this.save({ ...last, outsideSince: undefined, epoch: undefined });
  }
  setDuty(m: Member, duty: Member['duty'], now: number) {
    const stats = { insideMs: 0, readings: 0, departures: 0, breaks: 0, ...m.stats, lastInside: undefined };
    if (duty === 'Break' && m.duty !== duty) stats.breaks++;
    if (m.duty === 'Break' && m.dutyAt) stats.breakMs = (stats.breakMs ?? 0) + now - m.dutyAt;
    if (duty === 'Authorized movement' || duty === 'Reassigned') stats.movements = (stats.movements ?? 0) + 1;
    this.put('member', m.id, { ...m, duty, stats, dutyAt: now });
    const id = this.get<string>('previous', m.id);
    const last = id && this.get<Check>('check', id);
    if (last) this.save({ ...last, outsideSince: undefined, epoch: undefined });
    if (duty === 'Break' || duty === 'Checked out') {
      this.stopSharing(m.id);
      for (const c of this.all<Check>('check'))
        if (c.member === m.id && !complete(c) && now < c.flag)
          this.save({ ...c, result: 'Excused', received: now });
    }
  }
  // staffing=false when the store holds one person's rows: coverage needs the whole board.
  tick(now: number, staffing = true) {
    const s = this.settings();
    this.prune(now - s.retention * 86400000);
    const all = this.members().filter((m) => m.start <= now && m.end > now && m.duty !== 'Checked out');
    const checks = this.all<Check>('check').filter((c) => c.due >= now - 86400000);
    const byId = new Map<string, Check[]>();
    for (const c of checks) {
      let group = byId.get(c.member);
      if (!group) {
        group = [];
        byId.set(c.member, group);
      }
      group.push(c);
    }
    const rows: Row[] = [];
    for (const m of all) {
      const group = (byId.get(m.id) || []).sort((a, b) => b.due - a.due);
      const last = group.filter((c) => c.fix).sort((a, b) => b.fix!.captured - a.fix!.captured)[0];
      const recent = group.find((c) => c.kind !== 'Foreground');
      const due = m.start + Math.floor((now - m.start) / (s.interval * minute)) * s.interval * minute;
      if (m.duty !== 'Break' && (!recent || recent.due < due)) {
        // An open manual request must not erase an upcoming deadline or escalation.
        const overlap =
          recent &&
          recent.kind === 'Manual' &&
          recent.escalate > due &&
          (!complete(recent) || (recent.received || 0) >= due);
        if (!overlap) group.unshift(this.create(m, recent ? 'Scheduled' : 'Initial', recent ? due : now));
      }
      const newest = group.find((c) => c.kind !== 'Foreground');
      const pending =
        newest && !complete(newest) && m.duty !== 'Break' ? { ...newest, fix: undefined } : undefined;
      const consent = this.get<boolean>('consent', m.id);
      const lease = this.get<number>('stream','background:'+m.id);
      if (lease && lease <= now) this.stopSharing(m.id);
      const stream = this.get<boolean>('stream', m.id);
      const verified =
        newest?.result === 'Verified in person' && (!last || (newest.received ?? 0) >= (last.received ?? 0));
      let status = pending
        ? state(pending, now)
        : verified
          ? 'Verified in person'
          : last?.result || 'Unavailable';
      if (m.duty === 'Break') status = 'Break';
      if (m.duty === 'Authorized movement' || m.duty === 'Reassigned') {
        if (status === 'Outside') status = m.duty;
      }
      if (consent === false) status = pending && now >= pending.flag ? state(pending, now) : 'Withdrawn';
      const row: Row = {
        ...m,
        consent,
        stream,
        background: !!lease && lease > now,
        status,
        next: nextDue(m, now, s.interval),
        pending,
        last: consent === false || m.duty === 'Break' ? undefined : last,
      };
      row.monitor = monitoring(row, now, s);
      if (row.monitor && !pending && (!verified || m.duty === 'Break')) row.status = row.monitor;
      rows.push(row);
    }
    const bucket = Math.floor(now / (5 * minute));
    if (staffing && rows.length && this.get<number>('sync','staffing') !== bucket) {
      const targets = Object.fromEntries([...new Set(rows.map(r=>r.team))].map(team=>
        [team,this.get<number>('config','target:'+team)]));
      for(const g of coverage(rows,targets,now,s))
        this.put('staffing',g.team+':'+bucket,{...g,at:now});
      this.put('sync','staffing',bucket);
    }
    return rows;
  }
}

export class Store extends TrackingStore {
  constructor(readonly db: DatabaseSync) {
    super();
  }
  entries<T>(kind: string): [string, T][] {
    return this.db
      .prepare('select key,value from entries where kind=?')
      .all(kind)
      .map((x) => [String(x.key), JSON.parse(String(x.value))]);
  }
  get<T>(kind: string, key: string): T | undefined {
    const x = this.db.prepare('select value from entries where kind=? and key=?').get(kind, key);
    return x ? JSON.parse(String(x.value)) : undefined;
  }
  protected write(kind: string, key: string, value?: unknown) {
    if (value === undefined) this.db.prepare('delete from entries where kind=? and key=?').run(kind, key);
    else
      this.db
        .prepare('insert or replace into entries values(?,?,?,?)')
        .run(kind, key, JSON.stringify(value), Date.now());
  }
  protected prune(cutoff: number) {
    this.db.prepare("delete from entries where kind='trail' and json_extract(value,'$.captured')<?")
      .run(Date.now()-7*86400000);
    this.db.prepare("delete from entries where kind not in ('config','zone') and updated<?").run(cutoff);
    this.db.prepare("delete from entries where kind='check' and json_extract(value,'$.due')<?").run(cutoff);
  }
  transaction<T>(fn: () => T) {
    this.db.exec('begin immediate');
    try {
      const result = fn();
      this.db.exec('commit');
      return result;
    } catch (e) {
      this.db.exec('rollback');
      throw e;
    }
  }
}
