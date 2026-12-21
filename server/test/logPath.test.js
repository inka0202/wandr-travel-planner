import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { logPath } from '../src/utils/logPath.js';

describe('logPath', () => {
  it('drops the query string', () => {
    assert.equal(logPath('/api/geocode?q=Krak%C3%B3w'), '/api/geocode');
    assert.equal(
      logPath('/api/attractions?lat=50.06&lng=19.94&start=2027-01-01'),
      '/api/attractions',
    );
    assert.equal(logPath('/api/reports?place=1&name=X&format=pdf'), '/api/reports');
  });

  it('masks public link tokens, also on copy', () => {
    assert.equal(logPath('/api/public/trips/abc123secret'), '/api/public/trips/:token');
    assert.equal(logPath('/api/public/trips/abc123secret/copy'), '/api/public/trips/:token/copy');
  });

  it('leaves other paths alone', () => {
    assert.equal(
      logPath('/api/trips/65f0c0ffee0000000000abcd'),
      '/api/trips/65f0c0ffee0000000000abcd',
    );
    assert.equal(logPath('/health'), '/health');
    assert.equal(logPath(undefined), '');
  });
});
