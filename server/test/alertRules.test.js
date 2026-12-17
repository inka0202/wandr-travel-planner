import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  alertText,
  alertWindow,
  checkAlertDaily,
  compareDay,
  locationKey,
} from '../src/utils/alertRules.js';

const ZONES = ['UTC', 'Europe/Warsaw', 'America/Los_Angeles', 'Pacific/Kiritimati'];
const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const day = (fields) => ({
  date: '2026-12-19',
  tempMax: 10,
  precipitationProb: 20,
  weatherCode: 3,
  ...fields,
});

// Runs the days in order the way the job does: each result's reference is the next input.
const series = (days) => {
  let reference = null;
  return days.map((d) => {
    const result = compareDay(reference, day(d));
    reference = result.reference;
    return result.changes;
  });
};

const rainSeries = (...probs) => series(probs.map((p) => ({ precipitationProb: p })));

describe('compareDay: baseline', () => {
  it('the first sight of a day only stores a reference', () => {
    const { reference, changes } = compareDay(null, day({ weatherCode: 95 }));
    assert.deepEqual(changes, []);
    assert.deepEqual(reference, { rain: false, tempMax: 10, snow: false, storm: true });
  });

  it('a missing value keeps that part without a reference, then the next one is a baseline', () => {
    const [first, second] = series([
      { precipitationProb: null, tempMax: null, weatherCode: null },
      { precipitationProb: 90, tempMax: -5, weatherCode: 71 },
    ]);
    assert.deepEqual(first, []);
    assert.deepEqual(second, []);
  });

  it('a missing value keeps the reference instead of reading as dry', () => {
    const [, missing, back] = rainSeries(80, null, 80);
    assert.deepEqual(missing, []);
    assert.deepEqual(back, []);
  });
});

describe('compareDay: rain needs a real jump (A3, A5)', () => {
  const rainChanges = (changes) =>
    changes.filter((c) => c.part === 'rain').map((c) => (c.on ? 'on' : 'off'));

  for (const [probs, expected] of [
    [
      [48, 53, 49],
      [[], [], []],
    ],
    [
      [35, 50, 65],
      [[], [], ['on']],
    ],
    [
      [50, 95],
      [[], []],
    ],
    [
      [45, 62],
      [[], ['on']],
    ],
    [
      [70, 45],
      [[], []],
    ],
    [
      [70, 35],
      [[], ['off']],
    ],
    [
      [70, 41, 40],
      [[], [], ['off']],
    ],
    [
      [30, 59, 60],
      [[], [], ['on']],
    ],
  ]) {
    it(`${probs.join(' → ')}`, () => {
      assert.deepEqual(rainSeries(...probs).map(rainChanges), expected);
    });
  }

  it('says "no longer" after an alert, not again for the same side', () => {
    assert.deepEqual(rainSeries(20, 70, 80, 30).map(rainChanges), [[], ['on'], [], ['off']]);
  });
});

describe('compareDay: temperature, snow, storm', () => {
  it('a slow drift alerts once it reaches 5 °C from the reference, then moves the reference', () => {
    const changes = series([14, 12, 10, 9, 8, 4].map((t) => ({ tempMax: t })));
    assert.deepEqual(
      changes.map((c) => c.map(({ delta, tempMax }) => [delta, tempMax])),
      [[], [], [], [[-5, 9]], [], [[-5, 4]]],
    );
  });

  it('snow and storm turn on and off', () => {
    const parts = series([3, 71, 71, 95, 3].map((code) => ({ weatherCode: code }))).map((c) =>
      c.map(({ part, on }) => `${part}:${on}`),
    );
    assert.deepEqual(parts, [[], ['snow:true'], [], ['storm:true', 'snow:false'], ['storm:false']]);
  });

  it('snow replaces rain on the same day, and the rain reference still moves (A13)', () => {
    const [, snowy, later] = series([
      { precipitationProb: 10, weatherCode: 3 },
      { precipitationProb: 90, weatherCode: 73 },
      { precipitationProb: 90, weatherCode: 73 },
    ]);
    assert.deepEqual(
      snowy.map((c) => c.part),
      ['snow'],
    );
    assert.deepEqual(later, []);
  });

  it('only the part that alerted gets a new reference (A5)', () => {
    let reference = compareDay(null, day({ precipitationProb: 70, tempMax: 10 })).reference;
    const hot = compareDay(reference, day({ precipitationProb: 45, tempMax: 16 }));
    assert.deepEqual(
      hot.changes.map((c) => c.part),
      ['tempMax'],
    );
    reference = hot.reference;
    assert.equal(reference.rain, true);
    const wet = compareDay(reference, day({ precipitationProb: 62, tempMax: 16 }));
    assert.deepEqual(wet.changes, []);
  });
});

describe('alertText', () => {
  const change = (part, date, extra = {}) => ({ part, date, on: true, ...extra });

  it('one change, word for word as architecture §6.7', () => {
    assert.equal(
      alertText([change('rain', '2026-12-14')]),
      'Forecast update: rain is now expected on Mon, Dec 14.',
    );
  });

  it('two changes, ordered storm before temperature', () => {
    assert.equal(
      alertText([
        change('tempMax', '2026-12-15', { delta: -6, tempMax: 4 }),
        change('storm', '2026-12-14'),
      ]),
      'Forecast update: storms are now expected on Mon, Dec 14, and it will be 6° colder on Tue, Dec 15 (high 4 °C).',
    );
  });

  it('three changes: "1 more change"', () => {
    assert.equal(
      alertText([
        change('rain', '2026-12-15'),
        change('storm', '2026-12-14'),
        change('snow', '2026-12-16', { on: false }),
      ]),
      'Forecast update: storms are now expected on Mon, Dec 14, snow is no longer expected on Wed, Dec 16, and 1 more change.',
    );
  });

  it('five changes: storm > snow > rain > temperature, earliest day first', () => {
    assert.equal(
      alertText([
        change('tempMax', '2026-12-14', { delta: 7, tempMax: 20 }),
        change('rain', '2026-12-16', { on: false }),
        change('rain', '2026-12-15'),
        change('snow', '2026-12-17'),
        change('storm', '2026-12-18', { on: false }),
      ]),
      'Forecast update: storms are no longer expected on Fri, Dec 18, snow is now expected on Thu, Dec 17, and 3 more changes.',
    );
  });

  it('no changes, no text', () => {
    assert.equal(alertText([]), null);
  });
});

describe('locationKey', () => {
  it('groups to 2 decimals and the time zone; no zone is auto', () => {
    assert.equal(
      locationKey({ latitude: 54.3512, longitude: 18.6466, timezone: 'Europe/Warsaw' }),
      '54.35,18.65,Europe/Warsaw',
    );
    assert.equal(locationKey({ latitude: 54.349, longitude: 18.649 }), '54.35,18.65,auto');
  });
});

for (const zone of ZONES) {
  describe(`dates with the server in TZ=${zone}`, () => {
    const trip = (start, end, timezone) => ({
      startDate: new Date(`${start}T00:00:00Z`),
      endDate: new Date(`${end}T00:00:00Z`),
      destination: { timezone },
    });

    it('alertWindow: before, checking from 6 days ahead, ended after the end date', () => {
      process.env.TZ = zone;
      const now = new Date('2026-12-17T12:00:00Z');
      assert.equal(alertWindow(trip('2026-12-24', '2026-12-26'), now), 'before');
      assert.equal(alertWindow(trip('2026-12-23', '2026-12-26'), now), 'checking');
      assert.equal(alertWindow(trip('2026-12-10', '2026-12-17'), now), 'checking');
      assert.equal(alertWindow(trip('2026-12-10', '2026-12-16'), now), 'ended');
    });

    it("alertWindow uses the destination's day", () => {
      process.env.TZ = zone;
      // Already Dec 18 in Auckland, still Dec 17 in UTC.
      const now = new Date('2026-12-17T13:00:00Z');
      assert.equal(alertWindow(trip('2026-12-10', '2026-12-17', 'Pacific/Auckland'), now), 'ended');
      assert.equal(alertWindow(trip('2026-12-10', '2026-12-17'), now), 'checking');
    });

    it('checkAlertDaily: dates from UTC yesterday to today + 7, ascending; nulls allowed', () => {
      process.env.TZ = zone;
      const now = new Date('2026-12-17T00:30:00Z');
      const good = [
        { date: '2026-12-16', tempMax: 3, precipitationProb: null, weatherCode: 3 },
        { date: '2026-12-17', tempMax: null, precipitationProb: 40, weatherCode: null },
      ];
      assert.equal(checkAlertDaily(good, now), null);
      assert.equal(
        checkAlertDaily([{ ...good[0], date: '2026-12-15' }], now),
        'Invalid forecast date',
      );
      assert.equal(checkAlertDaily([good[1], good[0]], now), 'Invalid forecast date');
      assert.equal(
        checkAlertDaily([{ ...good[0], date: '2026-02-30' }], now),
        'Invalid forecast date',
      );
      assert.equal(
        checkAlertDaily([{ ...good[0], precipitationProb: 101 }], now),
        'Invalid precipitationProb',
      );
      assert.equal(checkAlertDaily([{ ...good[0], weatherCode: 42 }], now), 'Invalid weather code');
      assert.equal(checkAlertDaily([{ ...good[0], tempMax: 3.5 }], now), 'Invalid tempMax');
      assert.equal(checkAlertDaily('nope', now), 'Invalid forecast days');
    });
  });
}
