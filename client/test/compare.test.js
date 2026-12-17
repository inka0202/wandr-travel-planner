import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {
  best,
  comfortDistance,
  loadErrorText,
  parseIds,
  placesText,
  selectionFrom,
  weatherCell,
  weightedRating,
} from '../src/lib/compare.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const RANGE = { min: 2, max: 3 };
const id = (n) => String(n).padStart(24, 'a');

describe('parseIds', () => {
  it('2 or 3 distinct ids, in the order given', () => {
    assert.deepEqual(parseIds(`${id(1)},${id(2)}`, RANGE), [id(1), id(2)]);
    assert.deepEqual(parseIds(`${id(3)},${id(1)},${id(2)}`, RANGE), [id(3), id(1), id(2)]);
  });

  it('wrong count, duplicates (any case), bad ids, empty or no plan → null', () => {
    const upper = id(1).toUpperCase();
    for (const value of [
      id(1),
      [1, 2, 3, 4].map(id).join(','),
      `${id(1)},${id(1)}`,
      `${id(1)},${upper}`,
      `${id(1)},nope`,
      `${id(1)},`,
      '',
      null,
    ]) {
      assert.equal(parseIds(value, RANGE), null, String(value));
    }
    assert.equal(parseIds(`${id(1)},${id(2)}`, null), null);
  });
});

// Dates as the server sends them: UTC midnight.
const trip = (start, end) => ({
  startDate: `${start}T00:00:00.000Z`,
  endDate: `${end}T00:00:00.000Z`,
});
const day = (date, tempMax, tempMin, precipitationProb, windMax) => ({
  date,
  tempMax,
  tempMin,
  precipitationProb,
  windMax,
});
// The forecast from 2027-05-10: 7 days.
const week = [
  day('2027-05-10', 20, 10, 0, 10),
  day('2027-05-11', 21, 11, 10, 12),
  day('2027-05-12', 22, 12, 40, 30),
  day('2027-05-13', 23, 13, 20, 8),
  day('2027-05-14', 24, 14, 60, 15),
  day('2027-05-15', 25, 15, 5, 20),
  day('2027-05-16', 26, 16, 0, 25),
];
const forecast = { data: { daily: week } };

for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
  describe(`weatherCell in TZ=${zone}`, () => {
    const now = () => {
      process.env.TZ = zone;
      return new Date(2027, 4, 10, 12);
    };

    it('a trip fully inside: averages of highs and lows, the worst rain and wind', () => {
      assert.deepEqual(weatherCell(trip('2027-05-11', '2027-05-13'), forecast, now()), {
        state: 'forecast',
        high: 22,
        low: 12,
        rain: 40,
        wind: 30,
        days: 3,
        total: 3,
      });
    });

    it('a trip partly inside counts only the forecast days', () => {
      const cell = weatherCell(trip('2027-05-14', '2027-05-19'), forecast, now());
      assert.deepEqual([cell.days, cell.total, cell.high], [3, 6, 25]);
    });

    it('a trip in progress counts today and later', () => {
      const cell = weatherCell(trip('2027-05-07', '2027-05-11'), forecast, now());
      assert.deepEqual([cell.days, cell.total], [2, 5]);
    });

    it('a 1-day trip: that day', () => {
      const cell = weatherCell(trip('2027-05-12', '2027-05-12'), forecast, now());
      assert.deepEqual([cell.high, cell.low, cell.days, cell.total], [22, 12, 1, 1]);
    });

    it('starts in 10 days → later; ended yesterday → passed; no request needed', () => {
      assert.deepEqual(weatherCell(trip('2027-05-20', '2027-05-22'), undefined, now()), {
        state: 'later',
      });
      assert.deepEqual(weatherCell(trip('2027-05-01', '2027-05-09'), undefined, now()), {
        state: 'passed',
      });
    });

    it('loading, then a failed forecast', () => {
      const t = trip('2027-05-11', '2027-05-12');
      assert.deepEqual(weatherCell(t, undefined, now()), { state: 'loading' });
      assert.deepEqual(weatherCell(t, { error: new Error('x') }, now()), { state: 'error' });
    });
  });
}

describe('weatherCell: the destination is a day apart from the user', () => {
  it('no trip date in the forecast → later or passed, never numbers', () => {
    process.env.TZ = 'UTC';
    const now = new Date(2027, 4, 10, 12);
    const ahead = { data: { daily: week.slice(0, 6) } };
    assert.deepEqual(weatherCell(trip('2027-05-16', '2027-05-17'), ahead, now), {
      state: 'later',
    });
    const behind = { data: { daily: week.slice(1) } };
    assert.deepEqual(weatherCell(trip('2027-05-08', '2027-05-10'), behind, now), {
      state: 'passed',
    });
  });
});

describe('comfortDistance', () => {
  const comfort = { min: 18, max: 24 };
  it('0 inside the range, the gap outside', () => {
    assert.equal(comfortDistance(18, comfort), 0);
    assert.equal(comfortDistance(24, comfort), 0);
    assert.equal(comfortDistance(15, comfort), 3);
    assert.equal(comfortDistance(27, comfort), 3);
  });
});

describe('best', () => {
  it('lowest or highest wins; ties all win', () => {
    assert.deepEqual([...best([3, 1, 2])], [1]);
    assert.deepEqual([...best([3, 1, 2], { higher: true })], [0]);
    assert.deepEqual([...best([1, 4, 1])], [0, 2]);
  });

  it('all equal, one value or none → no highlight; nulls never win', () => {
    assert.equal(best([0, 0, 0]).size, 0);
    assert.equal(best([5, null, null]).size, 0);
    assert.equal(best([null, null]).size, 0);
    assert.deepEqual([...best([null, 2, 1])], [2]);
  });

  it('compares the shown values: 25.4 and 24.6 both show 25 → a tie', () => {
    const comfort = { min: 18, max: 24 };
    const shown = [25.4, 24.6, 30].map((v) => comfortDistance(Math.round(v), comfort));
    assert.deepEqual([...best(shown)], [0, 1]);
  });

  it('both inside the comfort range → equal, no highlight', () => {
    const comfort = { min: 18, max: 24 };
    assert.equal(best([20, 23].map((v) => comfortDistance(v, comfort))).size, 0);
  });
});

describe('weightedRating', () => {
  it('all ratings together, one decimal; none → null', () => {
    assert.equal(weightedRating({ sum: 12, count: 3, ratedPlaces: 2 }), 4);
    assert.equal(weightedRating({ sum: 13, count: 3, ratedPlaces: 2 }), 4.3);
    assert.equal(weightedRating({ sum: 0, count: 0, ratedPlaces: 0 }), null);
    assert.equal(weightedRating(undefined), null);
  });
});

describe('placesText', () => {
  it('none, one, many', () => {
    assert.equal(placesText(0), M.NO_PLACES);
    assert.equal(placesText(1), M.ONE_PLACE);
    assert.equal(placesText(7), M.PLACES(7));
  });
});

const failed = (code) => ({ response: { status: 400, data: { error: { code } } } });

describe('loadErrorText', () => {
  it('M77, M78 with the range, rate limit, connection; anything else M80', () => {
    assert.equal(loadErrorText(failed('PLUS_REQUIRED'), RANGE), M.M77);
    assert.equal(loadErrorText(failed('VALIDATION_ERROR'), RANGE), M.M78(2, 3));
    assert.equal(loadErrorText(failed('RATE_LIMITED'), RANGE), M.RATE_LIMITED);
    assert.equal(loadErrorText(new Error('Network Error'), RANGE), M.CONNECTION_ERROR);
    for (const code of ['INTERNAL', 'TRIP_NOT_FOUND', undefined]) {
      assert.equal(loadErrorText(failed(code), RANGE), M.M80, String(code));
    }
  });
});

describe('selectionFrom', () => {
  const params = (query) => new URLSearchParams(query);
  it('only in selection mode; keeps the order, drops unknown and repeated ids', () => {
    assert.equal(selectionFrom(params('trips=a,b'), ['a', 'b']), null);
    assert.deepEqual(selectionFrom(params('select=1'), ['a']), []);
    assert.deepEqual(selectionFrom(params('select=1&trips=b,x,a,b'), ['a', 'b']), ['b', 'a']);
  });
});
