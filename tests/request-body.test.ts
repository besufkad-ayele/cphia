import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptsJson, limitedBody } from '../app/lib/request-body';

test('JSON checks reject cross-site and non-JSON requests', () => {
  const accept = (type: string, site: string) =>
    acceptsJson(
      new Request('https://practice.invalid', { headers: { 'content-type': type, 'sec-fetch-site': site } }),
    );
  assert.equal(accept('application/json; charset=UTF-8', 'same-origin'), true);
  assert.equal(accept('application/json', 'cross-site'), false);
  assert.equal(accept('text/plain; application/json', 'same-origin'), false);
});

test('body reader enforces actual byte size without requiring a length header', async () => {
  const request = (headers: Record<string, string> = {}) =>
    new Request('https://practice.invalid', { method: 'POST', headers, body: 'ሰላም' });
  assert.equal(await limitedBody(request(), 8), null);
  assert.equal(await limitedBody(request({ 'content-length': '1' }), 8), null);
  assert.equal(await limitedBody(request({ 'content-length': '120' }), 9), null);
  assert.equal(await (await limitedBody(request(), 9))?.text(), 'ሰላም');
});
