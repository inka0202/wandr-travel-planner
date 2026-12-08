import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, nextMidnight, WARSAW, PACIFIC } from '../src/utils/days.js';

// The answers must not depend on the server's own time zone.
const SERVER_ZONES = [
  'UTC',
  'Europe/Warsaw',
  'America/Los_Angeles',
  'Asia/Kolkata',
  'Pacific/Kiritimati',
];

const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const at = (iso) => new Date(iso);
const HOUR = 60 * 60 * 1000;

for (const serverZone of SERVER_ZONES) {
  describe(`days with the server in TZ=${serverZone}`, () => {
    it('dayKey: Warsaw switches day at local midnight, winter and summer', () => {
      process.env.TZ = serverZone;
      // Winter: Warsaw is UTC+1
      assert.equal(dayKey(WARSAW, at('2026-12-02T22:59:59.999Z')), '2026-12-02');
      assert.equal(dayKey(WARSAW, at('2026-12-02T23:00:00.000Z')), '2026-12-03');
      // Summer: UTC+2
      assert.equal(dayKey(WARSAW, at('2026-07-01T21:59:59.999Z')), '2026-07-01');
      assert.equal(dayKey(WARSAW, at('2026-07-01T22:00:00.000Z')), '2026-07-02');
      assert.equal(dayKey(WARSAW, at('2026-12-31T23:30:00Z')), '2027-01-01');
    });

    it('dayKey: Pacific switches day at local midnight, winter and summer', () => {
      process.env.TZ = serverZone;
      // Winter: UTC-8
      assert.equal(dayKey(PACIFIC, at('2026-12-03T07:59:59.999Z')), '2026-12-02');
      assert.equal(dayKey(PACIFIC, at('2026-12-03T08:00:00.000Z')), '2026-12-03');
      // Summer: UTC-7
      assert.equal(dayKey(PACIFIC, at('2026-07-02T06:59:59.999Z')), '2026-07-01');
      assert.equal(dayKey(PACIFIC, at('2026-07-02T07:00:00.000Z')), '2026-07-02');
    });

    it('nextMidnight: the next local midnight, strictly after now', () => {
      process.env.TZ = serverZone;
      assert.deepEqual(
        nextMidnight(WARSAW, at('2026-12-02T12:00:00Z')),
        at('2026-12-02T23:00:00Z'),
      );
      assert.deepEqual(
        nextMidnight(WARSAW, at('2026-12-02T23:00:00Z')),
        at('2026-12-03T23:00:00Z'),
      );
      assert.deepEqual(
        nextMidnight(WARSAW, at('2026-12-31T23:30:00Z')),
        at('2027-01-01T23:00:00Z'),
      );
      assert.deepEqual(
        nextMidnight(PACIFIC, at('2026-12-03T07:00:00Z')),
        at('2026-12-03T08:00:00Z'),
      );
    });

    it('Warsaw clock changes: 23-hour day in March, 25-hour day in October', () => {
      process.env.TZ = serverZone;
      // Clocks go forward on Sunday 29 March 2026 (01:00 UTC)
      const mar29 = nextMidnight(WARSAW, at('2026-03-28T12:00:00Z'));
      const mar30 = nextMidnight(WARSAW, mar29);
      assert.deepEqual(mar29, at('2026-03-28T23:00:00Z'));
      assert.deepEqual(mar30, at('2026-03-29T22:00:00Z'));
      assert.equal(mar30 - mar29, 23 * HOUR);
      assert.equal(dayKey(WARSAW, mar29), '2026-03-29');
      assert.equal(dayKey(WARSAW, new Date(mar30 - 1)), '2026-03-29');

      // Clocks go back on Sunday 25 October 2026 (01:00 UTC)
      const oct25 = nextMidnight(WARSAW, at('2026-10-24T12:00:00Z'));
      const oct26 = nextMidnight(WARSAW, oct25);
      assert.deepEqual(oct25, at('2026-10-24T22:00:00Z'));
      assert.deepEqual(oct26, at('2026-10-25T23:00:00Z'));
      assert.equal(oct26 - oct25, 25 * HOUR);
    });

    it('Pacific clock changes: 23-hour day in March, 25-hour day in November', () => {
      process.env.TZ = serverZone;
      // Clocks go forward on Sunday 8 March 2026 (10:00 UTC)
      const mar8 = nextMidnight(PACIFIC, at('2026-03-07T20:00:00Z'));
      const mar9 = nextMidnight(PACIFIC, mar8);
      assert.deepEqual(mar8, at('2026-03-08T08:00:00Z'));
      assert.deepEqual(mar9, at('2026-03-09T07:00:00Z'));
      assert.equal(mar9 - mar8, 23 * HOUR);

      // Clocks go back on Sunday 1 November 2026 (09:00 UTC)
      const nov1 = nextMidnight(PACIFIC, at('2026-10-31T20:00:00Z'));
      const nov2 = nextMidnight(PACIFIC, nov1);
      assert.deepEqual(nov1, at('2026-11-01T07:00:00Z'));
      assert.deepEqual(nov2, at('2026-11-02T08:00:00Z'));
      assert.equal(nov2 - nov1, 25 * HOUR);
    });

    it('nextMidnight from inside the changed hours lands on the right midnight', () => {
      process.env.TZ = serverZone;
      assert.deepEqual(
        nextMidnight(WARSAW, at('2026-10-25T00:30:00Z')),
        at('2026-10-25T23:00:00Z'),
      );
      assert.deepEqual(
        nextMidnight(WARSAW, at('2026-10-25T01:30:00Z')),
        at('2026-10-25T23:00:00Z'),
      );
      assert.deepEqual(
        nextMidnight(PACIFIC, at('2026-03-08T10:30:00Z')),
        at('2026-03-09T07:00:00Z'),
      );
    });
  });
}

describe('days defaults', () => {
  it('uses the current time when now is not given', () => {
    const before = Date.now();
    const next = nextMidnight(WARSAW);
    assert.ok(next > before && next - before <= 25 * HOUR);
    assert.match(dayKey(PACIFIC), /^\d{4}-\d{2}-\d{2}$/);
  });
});
