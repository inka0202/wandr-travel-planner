// The server's safePath is the source of truth.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { safePath } from '../../server/src/utils/safePath.js';
import { safeNext } from '../src/lib/safeRedirect.js';

const ORIGIN = 'https://wandr.example';

const INPUTS = [
  '/trips',
  '/trips/abc?x=1#share',
  '/search?name=Rome&lat=41.9&lng=12.5',
  '/a/../b',
  '/%2F%2Fevil.example',
  '//evil.example',
  '/\\evil.example',
  '/\t/evil.example',
  '/\nfoo',
  'https://evil.example/trips',
  'javascript:alert(1)',
  'trips',
  '',
  null,
  undefined,
  42,
];

describe('safeNext matches the server', () => {
  it('gives the same path for every input', () => {
    for (const raw of INPUTS) {
      assert.equal(safeNext(raw, ORIGIN), safePath(raw, ORIGIN), JSON.stringify(raw));
      assert.equal(safeNext(raw, ORIGIN, '/'), safePath(raw, ORIGIN, '/'), JSON.stringify(raw));
    }
  });
});
