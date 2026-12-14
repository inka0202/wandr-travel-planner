import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attractionsParams } from '../src/lib/attractionsQuery.js';

describe('attractionsParams', () => {
  it('sends the dates and the place', () => {
    assert.deepEqual(
      attractionsParams({
        lat: 38.72,
        lng: -9.14,
        start: '2027-05-01',
        end: '2027-05-05',
        place: '2267057',
      }),
      { lat: 38.72, lng: -9.14, start: '2027-05-01', end: '2027-05-05', place: '2267057' },
    );
  });

  it('leaves out a missing or empty place', () => {
    for (const place of [undefined, '']) {
      const params = attractionsParams({
        lat: 1,
        lng: 2,
        start: '2027-05-01',
        end: '2027-05-02',
        place,
      });
      assert.equal('place' in params, false);
    }
  });

  it('never sends a radius: the server has the default', () => {
    assert.equal('radius' in attractionsParams({ lat: 1, lng: 2 }), false);
  });
});
