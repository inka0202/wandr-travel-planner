import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { collaboratorCount, forecastState } from '../src/lib/tripView.js';

const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

// Dates as the server sends them: UTC midnight.
const trip = (start, end) => ({
  startDate: `${start}T00:00:00.000Z`,
  endDate: `${end}T00:00:00.000Z`,
});

for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
  describe(`forecastState in TZ=${zone}`, () => {
    it('ended before today → passed; ending today still has a forecast', () => {
      process.env.TZ = zone;
      const now = new Date(2027, 4, 10, 12);
      assert.equal(forecastState(trip('2027-05-01', '2027-05-09'), now), 'passed');
      assert.equal(forecastState(trip('2027-05-01', '2027-05-10'), now), 'forecast');
    });

    it('starting within the next 6 days → forecast; later → no forecast yet', () => {
      process.env.TZ = zone;
      const now = new Date(2027, 4, 10, 12);
      assert.equal(forecastState(trip('2027-05-16', '2027-05-20'), now), 'forecast');
      assert.equal(forecastState(trip('2027-05-17', '2027-05-20'), now), 'later');
    });
  });
}

describe('collaboratorCount', () => {
  it('everyone except the owner', () => {
    assert.equal(collaboratorCount({ members: [{}] }), 0);
    assert.equal(collaboratorCount({ members: [{}, {}, {}] }), 2);
    assert.equal(collaboratorCount({ memberCount: 4 }), 3);
    assert.equal(collaboratorCount({ memberCount: 1 }), 0);
    assert.equal(collaboratorCount({}), 0);
  });
});
