// One shared change check per server, however many live screens are open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coalesce, concerns, subscribe, watchEvery, watchState } from '../app/lib/tracking/revision-watch';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// A feed over a value: reports the teams once each time the value changes.
const feed = (value: () => string, teams: string[] | null = null) => {
  let last: string | undefined;
  return async () => {
    const now = value();
    const first = last === undefined;
    const changed = now !== last;
    last = now;
    return first || !changed ? undefined : teams;
  };
};

test('50 open screens share one database check and all hear each change', async () => {
  let reads = 0, revision = 'a';
  const base = feed(() => revision, ['t1']);
  const read = async () => (reads++, base());
  const heard = new Array(50).fill(0);
  const stops = await Promise.all(heard.map((_, i) => subscribe(() => heard[i]++, read)));
  assert.equal(watchState().listeners, 50);
  const before = reads;
  await wait(watchEvery * 2 + 200);
  assert.ok(reads - before <= 3, 'about one read a second, not one per screen: ' + (reads - before));
  assert.ok(heard.every((n) => n === 0), 'no change, no message');
  revision = 'b';
  await wait(watchEvery + 200);
  assert.ok(heard.every((n) => n === 1), 'every screen hears the change once');
  for (const stop of stops) stop();
  assert.deepEqual(watchState(), { listeners: 0, running: false });
});

test('a failing read never stops the watcher, and changes are coalesced per screen', async () => {
  let fail = true, revision = 'x';
  let heard = 0;
  const base = feed(() => revision);
  const stop = await subscribe(() => heard++, async () => {
    if (fail) throw Error('offline');
    return base();
  });
  await wait(watchEvery + 100);
  fail = false;
  revision = 'y';
  await wait(watchEvery * 2 + 200);
  assert.ok(heard >= 1);
  stop();

  let sent = 0;
  const c = coalesce(() => sent++, 300);
  c.change();
  c.change();
  c.change();
  assert.equal(sent, 1, 'first change goes at once');
  await wait(350);
  assert.equal(sent, 2, 'the rest collapse into one');
  c.stop();
});

test('a screen reloads only for its own teams; admins for everything', () => {
  const captain = new Set(['gate']);
  assert.equal(concerns(['gate'], captain), true);
  assert.equal(concerns(['hall'], captain), false);
  assert.equal(concerns(['*'], captain), true, 'settings changes reach everyone');
  assert.equal(concerns(['!'], captain), false, 'admin history changes skip team screens');
  assert.equal(concerns(null, captain), true, 'unknown scope reloads everyone');
  assert.equal(concerns(['hall', '!'], null), true, 'admins hear every change');
});
