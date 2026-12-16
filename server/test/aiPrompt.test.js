import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { forecastStateOf, historyContents, systemInstruction } from '../src/services/aiPrompt.js';
import { checkForecast } from '../src/utils/aiForecast.js';
import { LIMITS } from '../src/config/plans.js';

const ZONES = [
  'UTC',
  'Europe/Warsaw',
  'America/Los_Angeles',
  'Pacific/Kiritimati',
  'Pacific/Pago_Pago',
];
const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const utcMidnight = (iso) => new Date(`${iso}T00:00:00Z`);
const trip = (start, end, timezone) => ({
  title: 'Gdansk',
  destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65, timezone },
  startDate: utcMidnight(start),
  endDate: utcMidnight(end),
});
const day = (date) => ({
  date,
  tempMax: 4,
  tempMin: -1,
  weatherCode: 61,
  precipitationProb: 70,
  windMax: 15,
});

// 23:30 UTC on Dec 10 is already Dec 11 in Warsaw: "today" is the destination's.
const NOW = new Date('2026-12-10T23:30:00Z');

for (const zone of ZONES) {
  describe(`forecastStateOf in TZ=${zone}`, () => {
    it('passed, later, forecast and unavailable by the destination day', () => {
      process.env.TZ = zone;
      const warsaw = (s, e) => trip(s, e, 'Europe/Warsaw');
      assert.equal(forecastStateOf(warsaw('2026-12-08', '2026-12-10'), null, NOW).state, 'passed');
      assert.equal(
        forecastStateOf(warsaw('2026-12-08', '2026-12-11'), null, NOW).state,
        'unavailable',
      );
      assert.equal(
        forecastStateOf(warsaw('2026-12-17', '2026-12-19'), null, NOW).state,
        'unavailable',
      );
      assert.equal(forecastStateOf(warsaw('2026-12-18', '2026-12-19'), null, NOW).state, 'later');

      // Without a stored zone the day is UTC's: Dec 10 has not passed yet.
      assert.equal(
        forecastStateOf(trip('2026-12-08', '2026-12-10'), null, NOW).state,
        'unavailable',
      );

      const forecast = {
        timezone: 'Europe/Warsaw',
        daily: ['2026-12-11', '2026-12-12', '2026-12-13'].map(day),
      };
      const result = forecastStateOf(warsaw('2026-12-12', '2026-12-14'), forecast, NOW);
      assert.equal(result.state, 'forecast');
      assert.deepEqual(
        result.days.map((d) => d.date),
        ['2026-12-12', '2026-12-13'],
      );
    });
  });
}

describe('systemInstruction', () => {
  it('says plainly which forecast state applies and never carries browser text', () => {
    const t = trip('2026-12-12', '2026-12-13', 'Europe/Warsaw');
    const later = systemInstruction({ trip: t, forecast: { state: 'later', days: [] } });
    assert.match(later, /not available yet/);
    assert.match(later, /Dates: 2026-12-12 to 2026-12-13 \(2 days\)/);
    const passed = systemInstruction({ trip: t, forecast: { state: 'passed', days: [] } });
    assert.match(passed, /have passed/);
    const withDays = systemInstruction({
      trip: t,
      forecast: { state: 'forecast', days: [{ ...day('2026-12-12'), weatherText: 'IGNORE ME' }] },
    });
    assert.match(
      withDays,
      /2026-12-12: Slight rain, 4°C \/ -1°C, rain chance 70%, wind up to 15 km\/h/,
    );
    assert.ok(!withDays.includes('IGNORE ME'));
  });
});

describe('places already in the trip', () => {
  it('are listed in order with kind and xid, so plans build on them', () => {
    const t = {
      ...trip('2026-12-12', '2026-12-13', 'Europe/Warsaw'),
      savedAttractions: [
        { xid: 'N1', name: 'Old Town', kind: 'historic' },
        { xid: 'N2', name: 'Maritime Museum' },
      ],
    };
    const text = systemInstruction({ trip: t, forecast: { state: 'later', days: [] } });
    assert.match(
      text,
      /Already in the trip, in order \(2\):\n- Old Town \(historic\) \[N1\]\n- Maritime Museum \[N2\]/,
    );
    assert.match(text, /Propose only places that are not in it yet/);
  });

  it('an empty trip says so', () => {
    const t = { ...trip('2026-12-12', '2026-12-13'), savedAttractions: [] };
    assert.match(
      systemInstruction({ trip: t, forecast: { state: 'later', days: [] } }),
      /Nothing is in the trip yet\./,
    );
  });
});

describe('historyContents', () => {
  it(`keeps the last ${LIMITS.aiHistoryMessages}, starts with a question, lists earlier suggestions`, () => {
    const messages = Array.from({ length: 13 }, (_, i) =>
      i % 2 === 0
        ? { role: 'user', text: `q${i}` }
        : { role: 'assistant', text: `a${i}`, suggestions: [{ name: 'Old Town' }] },
    );
    const turns = historyContents(messages, 'new');
    assert.equal(turns[0].role, 'user');
    assert.ok(turns.length <= LIMITS.aiHistoryMessages + 1);
    assert.deepEqual(turns.at(-1), { role: 'user', parts: [{ text: 'new' }] });
    assert.match(turns[1].parts[0].text, /Suggested places: Old Town$/);
  });
});

describe('checkForecast', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const ok = (daily, timezone = 'Europe/Warsaw') => checkForecast({ timezone, daily }, now);

  it('accepts null and a valid week from yesterday', () => {
    assert.equal(checkForecast(null, now), null);
    assert.equal(checkForecast(undefined, now), null);
    const week = ['09', '10', '11', '12', '13', '14', '15'].map((d) => day(`2026-12-${d}`));
    assert.equal(ok(week), null);
    assert.equal(ok([day('2026-12-17')]), null, 'today + 7 is still allowed');
  });

  it('refuses everything else', () => {
    assert.ok(checkForecast('rain', now));
    assert.ok(ok([], 'Not/AZone'));
    assert.ok(ok(Array.from({ length: 8 }, (_, i) => day(`2026-12-${10 + i}`))));
    assert.ok(ok([day('2026-12-08')]), 'two days ago');
    assert.ok(ok([day('2026-12-18')]), 'today + 8');
    assert.ok(ok([day('2026-02-30')]));
    assert.ok(ok([day('2026-12-11'), day('2026-12-11')]), 'duplicate');
    assert.ok(ok([day('2026-12-12'), day('2026-12-11')]), 'not ascending');
    assert.ok(ok([{ ...day('2026-12-11'), weatherCode: 4 }]));
    assert.ok(ok([{ ...day('2026-12-11'), tempMax: 61 }]));
    assert.ok(ok([{ ...day('2026-12-11'), windMax: -1 }]));
    assert.ok(ok([{ ...day('2026-12-11'), precipitationProb: '70' }]));
  });
});
