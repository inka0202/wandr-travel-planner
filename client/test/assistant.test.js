import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {
  buildAssistantRows,
  footerState,
  forecastPayload,
  notAdded,
  starterPrompts,
  tripDays,
  wouldExceed,
} from '../src/lib/assistant.js';
import { inlineRuns, parseAiText } from '../src/lib/aiText.js';
import { assistantReducer, initialAssistant } from '../src/lib/assistantState.js';
import { promptKind } from '../src/lib/aiTripPrompt.js';
import { addMany, editStateFrom, tripEditReducer } from '../src/lib/tripEdit.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

const ZONES = ['UTC', 'Europe/Warsaw', 'America/Los_Angeles', 'Pacific/Kiritimati'];
const trip = (start, end, timezone) => ({
  destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65, timezone },
  startDate: `${start}T00:00:00.000Z`,
  endDate: `${end}T00:00:00.000Z`,
});
const day = (date, extra = {}) => ({
  date,
  tempMax: 4.4,
  tempMin: -1,
  weatherCode: 61,
  weatherText: 'Slight rain',
  precipitationProb: null,
  windMax: 15,
  ...extra,
});

describe('starter prompts and trip length', () => {
  for (const zone of ZONES) {
    it(`counts days from the date part in TZ=${zone}`, () => {
      process.env.TZ = zone;
      assert.equal(tripDays(trip('2026-12-12', '2026-12-14')), 3);
      assert.equal(tripDays(trip('2026-03-28', '2026-03-30')), 3, 'across a clock change');
    });
  }

  it('[n] is the trip length, at most 7', () => {
    assert.deepEqual(starterPrompts(trip('2026-12-12', '2026-12-13')), [
      'Plan 2 days here',
      M.AI_STARTER_RAIN,
      M.AI_STARTER_BEST,
    ]);
    assert.equal(starterPrompts(trip('2026-12-01', '2026-12-20'))[0], 'Plan 7 days here');
  });
});

describe('forecastPayload', () => {
  const now = new Date('2026-12-10T12:00:00');
  const weather = {
    timezone: 'Europe/Warsaw',
    daily: ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map((d) => day(d)),
  };

  for (const zone of ZONES) {
    it(`sends only the trip's days, the server's six fields, in TZ=${zone}`, () => {
      process.env.TZ = zone;
      const payload = forecastPayload(
        trip('2026-12-11', '2026-12-12', 'Europe/Warsaw'),
        weather,
        now,
      );
      assert.deepEqual(payload, {
        timezone: 'Europe/Warsaw',
        daily: [
          {
            date: '2026-12-11',
            tempMax: 4,
            tempMin: -1,
            weatherCode: 61,
            precipitationProb: 0,
            windMax: 15,
          },
          {
            date: '2026-12-12',
            tempMax: 4,
            tempMin: -1,
            weatherCode: 61,
            precipitationProb: 0,
            windMax: 15,
          },
        ],
      });
    });
  }

  it('null without a forecast, outside the trip, or for another time zone', () => {
    assert.equal(forecastPayload(trip('2026-12-11', '2026-12-12'), null, now), null);
    assert.equal(forecastPayload(trip('2026-12-20', '2026-12-21'), weather, now), null);
    assert.equal(
      forecastPayload(trip('2026-12-11', '2026-12-12', 'Asia/Tokyo'), weather, now),
      null,
    );
    assert.ok(forecastPayload(trip('2026-12-11', '2026-12-12'), weather, now), 'no stored zone');
  });
});

describe('footerState', () => {
  const panel = (deniedCode, extra = {}) => ({
    canSend: !deniedCode,
    deniedCode,
    plan: 'free',
    remainingToday: 3,
    limit: 5,
    resetsAt: '2026-12-11T08:00:00.000Z',
    ...extra,
  });

  it('open when nothing denies, closed with "You\'re offline." when offline', () => {
    assert.deepEqual(footerState({ state: panel(null), role: 'owner', online: true }), {
      open: true,
    });
    assert.deepEqual(footerState({ state: panel(null), role: 'owner', online: false }), {
      open: false,
      text: M.OFFLINE,
      upgrade: false,
    });
  });

  it('one reason for each code, with Upgrade only where upgrading helps', () => {
    const cases = [
      ['AI_EDITORS_WITH_PLUS_ONLY', 'editor', {}, M.M33, true],
      ['AI_EDITORS_WITH_PLUS_ONLY', 'viewer', {}, M.M33, false],
      ['TRIP_FROZEN', 'editor', {}, M.M26, false],
      ['TRIP_OVER_FREE_LIMIT', 'owner', {}, M.M27, true],
      ['AI_FREE_SCOPE', 'owner', {}, M.M32, true],
      ['AI_DAILY_LIMIT', 'owner', {}, M.M32a, true],
      ['AI_DAILY_LIMIT', 'owner', { plan: 'plus' }, M.M32b, false],
      ['AI_BUDGET_EXHAUSTED', 'owner', {}, M.M34('09:00'), false],
    ];
    for (const [code, role, extra, text, upgrade] of cases) {
      assert.deepEqual(
        footerState({ state: panel(code, extra), role, online: true }),
        { open: false, text, upgrade },
        `${code} ${role}`,
      );
    }
  });
});

describe('suggestions', () => {
  it('Added by xid, and the limit counts what would be added', () => {
    const list = [{ xid: 'A' }, { xid: 'B' }];
    assert.deepEqual(notAdded(list, new Set(['A'])), [{ xid: 'B' }]);
    assert.equal(wouldExceed(49, 1, 50), false);
    assert.equal(wouldExceed(49, 2, 50), true);
  });

  const state = editStateFrom({
    title: 'T',
    destination: { name: 'Gdansk' },
    startDate: '2026-12-12',
    endDate: '2026-12-13',
    notes: '',
    savedAttractions: [{ xid: 'A', name: 'A', latitude: 1, longitude: 1 }],
  });
  const place = (xid) => ({ xid, name: xid, latitude: 1, longitude: 2, kind: 'museums' });

  it('addMany appends new places in order, skips present ones and duplicates', () => {
    const result = addMany(state, [place('B'), place('A'), place('C'), place('B')], 50);
    assert.equal(result.added, 2);
    assert.deepEqual(
      result.state.attractions.map((a) => a.xid),
      ['A', 'B', 'C'],
    );
    assert.deepEqual(
      tripEditReducer(state, { type: 'addMany', places: [place('B')], max: 50 }).attractions.map(
        (a) => a.xid,
      ),
      ['A', 'B'],
    );
  });

  it('addMany adds none when the new places would pass the limit', () => {
    const result = addMany(state, [place('B'), place('C')], 2);
    assert.equal(result.overLimit, true);
    assert.equal(result.state, state);
    assert.equal(addMany(state, [place('A')], 1).overLimit, false, 'nothing new is never over');
  });
});

describe('aiText', () => {
  it('bold runs; unclosed or HTML-like text stays as typed', () => {
    assert.deepEqual(inlineRuns('Visit **Old Town** today'), [
      { text: 'Visit ', bold: false },
      { text: 'Old Town', bold: true },
      { text: ' today', bold: false },
    ]);
    assert.deepEqual(inlineRuns('a **b'), [{ text: 'a **b', bold: false }]);
    assert.deepEqual(inlineRuns('<script>x</script>'), [
      { text: '<script>x</script>', bold: false },
    ]);
  });

  it('paragraphs, bullet and numbered lists; links stay text', () => {
    const blocks = parseAiText(
      'Day 1:\nsee https://example.com\n\n- **Old Town**\n* Museum\n\n3. First\n4. Second',
    );
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['p', 'ul', 'ol'],
    );
    assert.equal(blocks[0].lines.length, 2);
    assert.deepEqual(blocks[0].lines[1], [{ text: 'see https://example.com', bold: false }]);
    assert.deepEqual(blocks[1].items[0], [{ text: 'Old Town', bold: true }]);
    assert.equal(blocks[2].start, 3);
    assert.deepEqual(blocks[2].items[1], [{ text: 'Second', bold: false }]);
  });
});

describe('assistantReducer', () => {
  const q = {
    _id: 'a1',
    role: 'user',
    clientId: 'c1',
    text: 'hi',
    createdAt: '2026-12-10T10:00:00Z',
  };
  const a = { _id: 'a2', role: 'assistant', text: 'hello', createdAt: '2026-12-10T10:00:01Z' };

  it('a stored question replaces the pending one, whichever way it arrives', () => {
    let state = assistantReducer(initialAssistant, {
      type: 'loaded',
      messages: [],
      hasOlder: false,
    });
    state = assistantReducer(state, { type: 'pending', clientId: 'c1', text: 'hi', at: 'now' });
    assert.equal(state.pending.clientId, 'c1');
    state = assistantReducer(state, { type: 'incoming', messages: [a, q] });
    assert.equal(state.pending, null);
    assert.deepEqual(
      state.messages.map((m) => m._id),
      ['a1', 'a2'],
    );
    const again = assistantReducer(state, { type: 'incoming', messages: [q] });
    assert.equal(again.messages.length, 2, 'merged by _id');
  });

  it('failed removes only its own pending question; the panel state follows the server', () => {
    let state = assistantReducer(initialAssistant, {
      type: 'pending',
      clientId: 'c2',
      text: 'x',
      at: 'now',
    });
    assert.equal(
      assistantReducer(state, { type: 'failed', clientId: 'other' }).pending.clientId,
      'c2',
    );
    state = assistantReducer(state, { type: 'failed', clientId: 'c2' });
    assert.equal(state.pending, null);
    const panel = { canSend: false, deniedCode: 'AI_DAILY_LIMIT' };
    assert.equal(assistantReducer(state, { type: 'incoming', messages: [], panel }).panel, panel);
  });

  it('rows: a label on questions only in shared trips; the assistant is always named', () => {
    const rows = buildAssistantRows(
      [{ ...q, author: { id: 'u', name: 'Ola', status: 'member' } }, a],
      { shared: true, now: new Date('2026-12-10T12:00:00Z') },
    );
    assert.deepEqual(
      rows.map((r) => r.type),
      ['day', 'message', 'message'],
    );
    assert.equal(rows[1].label, 'Ola asked');
    assert.equal(rows[2].label, M.AI_LABEL);
    const alone = buildAssistantRows([q], { shared: false });
    assert.equal(alone[1].label, null);
    const gone = buildAssistantRows(
      [{ ...q, author: { id: null, name: null, status: 'deleted' } }],
      {
        shared: true,
      },
    );
    assert.equal(gone[1].label, 'Deleted user asked');
  });
});

describe('promptKind', () => {
  const plan = (key) => ({
    key,
    limits: {
      aiTripPrompt: key === 'free' ? 'popup' : key === 'plus' ? 'small' : null,
      trips: key === 'free' ? { ai: 1, total: 3 } : { ai: null, total: 100 },
    },
    fixed: { aiTripPrompt: { perSearch: 1, notNowPerSession: 2 } },
  });
  const verified = { emailVerified: true };
  const trips = { manual: 0, ai: 0, overFreeLimit: false };
  const base = {
    user: verified,
    trips,
    startDate: '2026-12-12',
    notNow: 0,
    now: new Date('2026-12-10T12:00:00'),
  };

  it('popup for Free with the AI slot free, small for Plus under 100', () => {
    assert.equal(promptKind({ ...base, plan: plan('free') }), 'popup');
    assert.equal(promptKind({ ...base, plan: plan('plus') }), 'small');
  });

  it('nothing for guests, unverified, Partners, a used slot, over limit, 100 trips, past dates, two Not now', () => {
    assert.equal(promptKind({ ...base, user: null, plan: plan('free') }), null);
    assert.equal(promptKind({ ...base, user: { emailVerified: false }, plan: plan('free') }), null);
    assert.equal(promptKind({ ...base, plan: plan('partner') }), null);
    assert.equal(promptKind({ ...base, plan: plan('free'), trips: { ...trips, ai: 1 } }), null);
    assert.equal(
      promptKind({ ...base, plan: plan('free'), trips: { ...trips, overFreeLimit: true } }),
      null,
    );
    assert.equal(promptKind({ ...base, plan: plan('plus'), trips: { manual: 60, ai: 40 } }), null);
    assert.equal(promptKind({ ...base, plan: plan('free'), startDate: '2026-12-09' }), null);
    assert.equal(promptKind({ ...base, plan: plan('free'), notNow: 2 }), null);
    assert.equal(promptKind({ ...base, plan: plan('free'), notNow: 1 }), 'popup');
  });
});
