import { getSupabaseAdmin } from '../supabase/server';
import { enabled, sample, openStore, Store, TrackingStore } from './store';
import { syncRoster } from './roster';

type Entry = [string, string, unknown] | [string, string, unknown, string];
type Change = Entry | [string, string];
type Scope = {
  view: 'replay' | 'board' | 'history' | 'revision' | 'pair' | 'device' | 'subscribers' | 'person' | 'teams';
  key?: string;
  sent?: string[];
  /** For the 'teams' view: the team ids a captain or supervisor leads. */
  teams?: string[];
  prune?: boolean;
};

// Kinds that no live screen shows: changing them never asks screens to reload.
const silent = new Set(['audit', 'sent', 'sync', 'staffing', 'trail', 'presets', 'seen', 'pair', 'push', 'telegram', 'incident-opt-in']);

class Snapshot extends TrackingStore {
  private rows = new Map<string, Map<string, unknown>>();
  private hashes = new Map<string, string>();
  readonly changes = new Map<string, Change>();
  // Rows this batch changes, with the value each held when read: [kind, key, md5 | null].
  readonly expect = new Map<string, [string, string, string | null]>();
  // Teams whose live screens should reload after this batch; '*' means every screen.
  readonly teams = new Set<string>();

  constructor(entries: Entry[]) {
    super();
    for (const [kind, key, value, hash] of entries) {
      this.group(kind).set(key, value);
      if (hash) this.hashes.set(JSON.stringify([kind, key]), hash);
    }
  }
  private group(kind: string) {
    let group = this.rows.get(kind);
    if (!group) {
      group = new Map();
      this.rows.set(kind, group);
    }
    return group;
  }
  entries<T>(kind: string) {
    return [...this.group(kind)] as [string, T][];
  }
  get<T>(kind: string, key: string) {
    return this.group(kind).get(key) as T | undefined;
  }
  private teamOf(kind: string, key: string, value: unknown) {
    if (silent.has(kind) || (kind === 'config' && key === 'board-revision')) return undefined;
    const row = (value ?? this.get(kind, key)) as { team?: string; member?: string } | undefined;
    if (kind === 'review' || kind === 'zoneChange') return '!'; // admin history screens only
    if (kind === 'config') return key.startsWith('target:') ? key.slice(7) : '*';
    if (kind === 'zone' || kind === 'member') return row?.team ?? '*';
    const member =
      kind === 'check' ? row?.member
      : kind === 'consent' || kind === 'previous' ? key
      : kind === 'stream' ? key.replace(/^(replay|mobile|background|hidden):/, '')
      : undefined;
    return (member && this.get<{ team?: string }>('member', member)?.team) || '*';
  }
  protected write(kind: string, key: string, value?: unknown) {
    const team = this.teamOf(kind, key, value);
    if (team) this.teams.add(team);
    if (value === undefined) this.group(kind).delete(key);
    else this.group(kind).set(key, value);
    const id = JSON.stringify([kind, key]);
    this.changes.set(id, value === undefined ? [kind, key] : [kind, key, value]);
    // The legacy live update signal is never compared.
    // A row absent from the read is expected not to have appeared where the read could see it.
    if (!(kind === 'config' && key === 'board-revision') && !this.expect.has(id))
      this.expect.set(id, [kind, key, this.hashes.get(id) ?? null]);
  }
  transaction<T>(fn: () => T) {
    return fn(); // The entire snapshot is discarded on error.
  }
  protected prune() {
    // PostgreSQL handles retention across all rows in the scheduled commit.
  }
}

// The callback may be replayed on conflict. Network deliveries belong AFTER commit.
export async function withTracking<T>(
  scope: Scope,
  work: (store: TrackingStore) => T | Promise<T>,
): Promise<T> {
  if (!enabled) throw Error('Tracking disabled');
  if (sample) {
    const db = openStore();
    try {
      return await work(new Store(db));
    } finally {
      db.close();
    }
  }
  const db = getSupabaseAdmin();
  if (await rowMode(db)) {
    const result = await rowLevel(db, scope, work);
    if (result.ok) return result.value;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await db.rpc('tracking_snapshot', {
      p_view: scope.view === 'person' || scope.view === 'teams' ? 'board' : scope.view,
      p_key: scope.key ?? '',
      p_sent: scope.sent ?? [],
    });
    if (error || !data?.revision || !Array.isArray(data.entries)) throw Error('Tracking read failed');
    const store = new Snapshot(data.entries);
    const result = await work(store);
    if (!store.changes.size && !scope.prune) return result;
    const committed = await db.rpc('tracking_commit', {
      p_revision: data.revision,
      p_changes: [...store.changes.values()],
      p_prune: !!scope.prune,
    });
    if (committed.error || typeof committed.data !== 'boolean') throw Error('Tracking write failed');
    if (committed.data) return result;
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * (attempt + 1)));
  }
  throw Error('Concurrent tracking update. Retry.');
}

type Db = ReturnType<typeof getSupabaseAdmin>;

// Row-level saves need migrations 050 and 051. Without them the original whole-board functions
// are used, and the check is repeated every 5 minutes so applying them needs no restart.
let rows: { on: boolean; until: number } = { on: false, until: 0 };
let probing: Promise<boolean> | null = null;
const missing = (e: { code?: string } | null) => e?.code === 'PGRST202' || e?.code === '42883';

/** Tests: forget whether the row-level functions exist, so the next call checks again. */
export function forgetRowMode() {
  rows = { on: false, until: 0 };
}

function rowMode(db: Db) {
  if (Date.now() < rows.until) return Promise.resolve(rows.on);
  probing ??= (async () => {
    const { error } = await db.rpc('tracking_changes', { p_after: Number.MAX_SAFE_INTEGER });
    if (error && !missing(error)) throw Error('Tracking read failed');
    rows = { on: !error, until: Date.now() + (error ? 5 * 60000 : 60 * 60000) };
    return rows.on;
  })().finally(() => {
    probing = null;
  });
  return probing;
}

async function rowLevel<T>(
  db: Db,
  scope: Scope,
  work: (store: TrackingStore) => T | Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  const sent = scope.view === 'teams' ? (scope.teams ?? []) : (scope.sent ?? []);
  // Retries happen only when the same rows, a zone or the settings changed in between.
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await db.rpc('tracking_load', { p_view: scope.view, p_key: scope.key ?? '', p_sent: sent });
    if (missing(error)) {
      rows = { on: false, until: Date.now() + 5 * 60000 };
      return { ok: false };
    }
    if (error || !data?.revision || !Array.isArray(data.entries)) throw Error('Tracking read failed');
    const store = new Snapshot(data.entries);
    const value = await work(store);
    const changes = [...store.changes.values()].filter(([kind, key]) => !(kind === 'config' && key === 'board-revision'));
    if (!changes.length && !scope.prune) return { ok: true, value };
    const saved = await db.rpc('tracking_save', {
      p_view: scope.view,
      p_key: scope.key ?? '',
      p_sent: sent,
      p_expect: [...store.expect.values()],
      p_guard: data.guard,
      p_changes: changes,
      p_prune: !!scope.prune,
      p_teams: [...store.teams],
    });
    if (missing(saved.error)) {
      rows = { on: false, until: Date.now() + 5 * 60000 };
      return { ok: false };
    }
    if (saved.error || typeof saved.data !== 'boolean') throw Error('Tracking write failed');
    if (saved.data) return { ok: true, value };
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 25 * (attempt + 1)));
  }
  throw Error('Concurrent tracking update. Retry.');
}

// Volunteer and team screens read only part of the board, so the shift roster is refreshed
// separately, on the whole board, at most once per 30 s per server.
let refreshing: Promise<void> | null = null;
export function refreshRoster() {
  refreshing ??= withTracking({ view: 'board' }, (store) => syncRoster(store, Date.now())).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/**
 * What changed since the previous call: undefined for nothing, an array of team ids
 * ('*' = all, '!' = admin history), or null when the scope is unknown (reload everything).
 * The first call only sets the starting point.
 */
export function changeFeed() {
  let last: number | undefined;
  const seen = new Set<number>();
  let revision: string | undefined;
  let primed = false;
  let wasRows: boolean | undefined;
  return async (): Promise<string[] | null | undefined> => {
    if (!sample) {
      const db = getSupabaseAdmin();
      const on = await rowMode(db);
      const switched = wasRows !== undefined && wasRows !== on;
      wasRows = on;
      if (on) {
        const { data, error } = await db.rpc('tracking_changes', { p_after: last ?? null });
        if (error || !Array.isArray(data?.rows)) throw Error('Tracking read failed');
        const first = last === undefined;
        const teams = new Set<string>();
        let fresh = false;
        for (const [id, ids] of data.rows as [number, string[]][]) {
          if (seen.has(id)) continue;
          seen.add(id);
          if (!first) {
            fresh = true;
            for (const t of ids) teams.add(t);
          }
        }
        last = Math.max(last ?? 0, Number(data.last) || 0);
        for (const id of seen) if (id < last - 2000) seen.delete(id);
        if (switched) return null;
        return first || !fresh ? undefined : [...teams];
      }
      if (switched) {
        revision = undefined;
        primed = false;
        return null;
      }
    }
    const current = await withTracking({ view: 'revision' }, (store) => store.get<string>('config', 'board-revision'));
    if (!primed) {
      primed = true;
      revision = current;
      return undefined;
    }
    if (current === revision) return undefined;
    revision = current;
    return null;
  };
}
