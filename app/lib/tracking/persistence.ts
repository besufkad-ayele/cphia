import { getSupabaseAdmin } from '../supabase/server';
import { enabled, sample, openStore, Store, TrackingStore } from './store';
import { syncRoster } from './roster';

type Entry = [string, string, unknown] | [string, string, unknown, string];
type Change = Entry | [string, string];
type Scope = {
  view: 'replay' | 'board' | 'history' | 'revision' | 'pair' | 'device' | 'subscribers' | 'person';
  key?: string;
  sent?: string[];
  prune?: boolean;
};

class Snapshot extends TrackingStore {
  private rows = new Map<string, Map<string, unknown>>();
  private hashes = new Map<string, string>();
  readonly changes = new Map<string, Change>();
  // Rows this batch changes, with the value each held when read: [kind, key, md5 | null].
  readonly expect = new Map<string, [string, string, string | null]>();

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
  protected write(kind: string, key: string, value?: unknown) {
    if (value === undefined) this.group(kind).delete(key);
    else this.group(kind).set(key, value);
    const id = JSON.stringify([kind, key]);
    this.changes.set(id, value === undefined ? [kind, key] : [kind, key, value]);
    // The live update signal is written by every change and never compared.
    // A row absent from the read is expected to stay unwritten since then (null).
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
  if (Date.now() >= legacyUntil) {
    const result = await rowLevel(db, scope, work);
    if (result.ok) return result.value;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await db.rpc('tracking_snapshot', {
      p_view: scope.view === 'person' ? 'board' : scope.view,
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

// Without migration 043 (tracking_read/tracking_write) use the original functions, and look
// again every 5 minutes so applying the migration takes effect without a restart.
let legacyUntil = 0;
const missing = (e: { code?: string } | null) => e?.code === 'PGRST202' || e?.code === '42883';

async function rowLevel<T>(
  db: ReturnType<typeof getSupabaseAdmin>,
  scope: Scope,
  work: (store: TrackingStore) => T | Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false }> {
  // Each retry backs off a little more. Retries happen only when the same person's rows,
  // a zone or the settings changed in between.
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await db.rpc('tracking_read', {
      p_view: scope.view,
      p_key: scope.key ?? '',
      p_sent: scope.sent ?? [],
    });
    if (missing(error)) {
      legacyUntil = Date.now() + 5 * 60000;
      return { ok: false };
    }
    if (error || !data?.revision || !Array.isArray(data.entries)) throw Error('Tracking read failed');
    const store = new Snapshot(data.entries);
    const value = await work(store);
    if (!store.changes.size && !scope.prune) return { ok: true, value };
    const committed = await db.rpc('tracking_write', {
      p_expect: [...store.expect.values()],
      p_guard: data.guard,
      p_seq: data.seq ?? 0,
      p_changes: [...store.changes.values()],
      p_prune: !!scope.prune,
    });
    if (committed.error || typeof committed.data !== 'boolean') throw Error('Tracking write failed');
    if (committed.data) return { ok: true, value };
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 25 * (attempt + 1)));
  }
  throw Error('Concurrent tracking update. Retry.');
}

// Volunteer screens read only their own rows, so the shift roster is refreshed separately,
// on the whole board, at most once per 30 s per server.
let refreshing: Promise<void> | null = null;
export function refreshRoster() {
  refreshing ??= withTracking({ view: 'board' }, (store) => syncRoster(store, Date.now())).finally(() => {
    refreshing = null;
  });
  return refreshing;
}
