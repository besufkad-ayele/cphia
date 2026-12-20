// One "has anything changed?" check per server process, shared by every open live screen.
// Before this, each open map asked the database on its own every 0.75 s, so 50 open maps
// meant about 67 checks a second. Now it is one check a second, however many are open.

// A read returns undefined when nothing changed, the changed team ids, or null for "anything".
// It keeps its own position, so each call reports only what is new since the last one.
type Read = () => Promise<string[] | null | undefined>;
type Listener = (teams: string[] | null) => void;

export const watchEvery = 1000;
const listeners = new Set<Listener>();
let timer: ReturnType<typeof setInterval> | undefined;
let primed = false;
let missed = false;
let reading = false;
let source: Read | undefined;

async function tick() {
  if (reading || !source) return;
  reading = true;
  try {
    const result = await source();
    // After a failed first read, the screens may have missed a change: tell them once.
    const change = primed ? result : missed ? null : undefined;
    primed = true;
    missed = false;
    if (change !== undefined)
      for (const listener of [...listeners]) {
        try {
          listener(change);
        } catch {
          // One closed stream must not stop the others.
        }
      }
  } catch {
    // A failed read is retried on the next tick; screens also refresh every 15 s on their own.
    if (!primed) missed = true;
  } finally {
    reading = false;
  }
}

let priming: Promise<void> | undefined;

/**
 * Calls `listener` with the changed teams whenever tracking data changes, starting from the
 * position read before this resolves, so no change after subscribing is missed.
 * Resolves to unsubscribe.
 */
export async function subscribe(listener: Listener, read: Read) {
  source = read;
  listeners.add(listener);
  if (!timer) {
    primed = false;
    missed = false;
    timer = setInterval(tick, watchEvery);
    // Let the process exit in tests and on shutdown.
    (timer as { unref?: () => void }).unref?.();
    priming = tick();
  }
  await priming;
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
      source = undefined;
    }
  };
}

/** Test helper: how many screens are listening, and whether the shared check is running. */
export function watchState() {
  return { listeners: listeners.size, running: !!timer };
}

/**
 * Sends the first change at once, then at most one more per `gap` ms. Under heavy GPS
 * traffic this stops every open screen from reloading the whole board many times a second.
 */
export function coalesce(send: () => void, gap: number) {
  let lastSent = 0;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const fire = () => {
    waiting = undefined;
    lastSent = Date.now();
    send();
  };
  return {
    change() {
      if (waiting) return;
      const wait = lastSent + gap - Date.now();
      if (wait <= 0) fire();
      else waiting = setTimeout(fire, wait);
    },
    stop() {
      if (waiting) clearTimeout(waiting);
      waiting = undefined;
    },
  };
}

/** Whether a change to `teams` concerns a screen scoped to `scope` (null: an admin, sees all). */
export function concerns(teams: string[] | null, scope: ReadonlySet<string> | null) {
  return !teams || !scope || teams.some((t) => t === '*' || scope.has(t));
}
