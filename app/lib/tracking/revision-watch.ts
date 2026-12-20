// One "has anything changed?" check per server process, shared by every open live screen.
// Before this, each open map asked the database on its own every 0.75 s, so 50 open maps
// meant about 67 checks a second. Now it is one check a second, however many are open.

type Read = () => Promise<string | undefined>;
type Listener = () => void;

export const watchEvery = 1000;
const listeners = new Set<Listener>();
let timer: ReturnType<typeof setInterval> | undefined;
let last: string | undefined;
let primed = false;
let missed = false;
let reading = false;
let source: Read | undefined;

async function tick() {
  if (reading || !source) return;
  reading = true;
  try {
    const current = await source();
    // After a failed first read, the screens may have missed a change: tell them once.
    const changed = primed ? current !== last : missed;
    primed = true;
    missed = false;
    last = current;
    if (changed)
      for (const listener of [...listeners]) {
        try {
          listener();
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
 * Calls `listener` whenever the tracking revision changes, starting from the revision read
 * before this resolves, so no change after subscribing is missed. Resolves to unsubscribe.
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
