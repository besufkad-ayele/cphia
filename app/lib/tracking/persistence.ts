import { getSupabaseAdmin } from '../supabase/server';
import { enabled, sample, openStore, Store, TrackingStore } from './store';

type Entry = [string, string, unknown];
type Change = Entry | [string, string];
type Scope = {
  view: 'replay' | 'board' | 'history' | 'revision' | 'pair' | 'device' | 'subscribers';
  key?: string;
  sent?: string[];
  prune?: boolean;
};

class Snapshot extends TrackingStore {
  private rows = new Map<string, Map<string, unknown>>();
  readonly changes = new Map<string, Change>();

  constructor(entries: Entry[]) {
    super();
    for (const [kind, key, value] of entries) this.group(kind).set(key, value);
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
    this.changes.set(JSON.stringify([kind, key]), value === undefined ? [kind, key] : [kind, key, value]);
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
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await db.rpc('tracking_snapshot', {
      p_view: scope.view,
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
