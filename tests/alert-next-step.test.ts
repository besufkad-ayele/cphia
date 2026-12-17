import test from 'node:test';
import assert from 'node:assert/strict';
import { cast, practiceDesk } from '../app/lib/alerts/practice';
import { nextStep } from '../components/alerts/next-step';

test('guidance follows the responder and reporter through reopening and closure', () => {
  const desk = practiceDesk();
  const [, reporter, captain] = cast;
  const current = (actor: typeof captain) =>
    desk(actor).items.find((i) => i.category === 'Supervisor needed')!;
  function take(actor: typeof captain, expected: string, selected = expected) {
    const item = current(actor);
    assert.equal(nextStep(item).action, expected);
    desk(actor, { id: item.id, revision: item.revision, action: selected, text: 'Practice update' });
  }
  assert.equal(nextStep(current(reporter)).action, undefined);
  for (const reply of ['Issue still exists', 'Issue resolved']) {
    for (const action of ['Acknowledge', 'Respond', 'On scene', 'Resolve']) take(captain, action);
    assert.equal(nextStep(current(captain)).action, undefined);
    take(reporter, 'Issue resolved', reply);
  }
  take(captain, 'Close');
  assert.equal(nextStep(current(reporter)).label, 'View history');
});

test('only authorized actions are suggested and admins can follow up with the assigned responder', () => {
  const desk = practiceDesk();
  for (const actor of cast)
    for (const item of desk(actor).items) {
      const { action } = nextStep(item);
      if (action) assert.ok(item.allowed.includes(action));
    }
  const admin = cast[0];
  const incident = desk(admin).items.find((i) => i.category === 'Medical emergency')!;
  const board = desk(admin, { id: incident.id, revision: incident.revision, action: 'Acknowledge' });
  const updated = board.items.find((i) => i.id === incident.id)!;
  assert.ok(nextStep(updated).hint.includes('Eden Demo'));
});
