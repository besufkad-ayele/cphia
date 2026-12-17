import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from 'node:util';
import { configure } from '../scripts/setup-email.mjs';

const key = 're_' + 'fictional'.repeat(3);
test('email setup preserves unrelated values and is repeatable', () => {
  const input = 'KEEP="unchanged"\nEMAIL_FROM=\nRESEND_API_KEY=\n';
  const result = configure(input, 'desk@event.invalid', key);
  const env = parseEnv(result);
  assert.equal(env.KEEP, 'unchanged');
  assert.equal(env.EMAIL_FROM, 'CPHIA Volunteers <desk@event.invalid>');
  assert.equal(env.RESEND_API_KEY, key);
  assert.equal(configure(result, 'desk@event.invalid', key), result);
});
test('mail setup rejects placeholders, multiline input and malformed keys', () => {
  assert.throws(() => configure('', 'a@your-verified-domain.com', key));
  assert.throws(() => configure('', 'a@event.invalid\nB=1', key));
  assert.throws(() => configure('', 'a@event.invalid', 'wrong'));
});
