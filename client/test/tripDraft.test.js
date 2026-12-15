import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TRIP_DRAFT_KEY } from '../src/lib/constants.js';
import {
  blocksSaving,
  clearDraft,
  draftAction,
  draftMatches,
  draftSearch,
  queryFromParams,
  readDraft,
  tripPayload,
  writeDraft,
} from '../src/lib/tripDraft.js';

const memoryStorage = () => {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    items,
  };
};

const throwingStorage = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('quota');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

const query = {
  name: 'Lisbon',
  country: 'Portugal',
  lat: '38.72',
  lng: '-9.14',
  tz: 'Europe/Lisbon',
  start: '2027-05-01',
  end: '2027-05-05',
  place: '2267057',
};

const tower = {
  xid: 'W123',
  name: 'Belém Tower',
  kind: 'towers',
  latitude: 38.69,
  longitude: -9.21,
  rate: 7,
};

const NOW = new Date(2027, 3, 1, 12); // 1 Apr 2027, local noon

describe('readDraft / writeDraft / clearDraft', () => {
  it('round trip keeps the query and only the saved attraction fields', () => {
    const storage = memoryStorage();
    writeDraft({ query, attractions: [tower] }, storage);
    const draft = readDraft(storage);
    assert.deepEqual(draft.query, query);
    assert.deepEqual(draft.attractions, [
      { xid: 'W123', name: 'Belém Tower', kind: 'towers', latitude: 38.69, longitude: -9.21 },
    ]);
  });

  it('no draft → null', () => {
    assert.equal(readDraft(memoryStorage()), null);
  });

  for (const [label, raw] of [
    ['broken JSON', '{not json'],
    ['another version', JSON.stringify({ v: 2, query, attractions: [] })],
    ['a missing query field', JSON.stringify({ v: 1, query: { name: 'X' }, attractions: [] })],
    [
      'an attraction without xid',
      JSON.stringify({ v: 1, query, attractions: [{ name: 'X', latitude: 1, longitude: 2 }] }),
    ],
    [
      'coordinates as strings',
      JSON.stringify({
        v: 1,
        query,
        attractions: [{ xid: 'A', name: 'X', latitude: '1', longitude: '2' }],
      }),
    ],
  ]) {
    it(`${label} → null and deleted`, () => {
      const storage = memoryStorage();
      storage.setItem(TRIP_DRAFT_KEY, raw);
      assert.equal(readDraft(storage), null);
      assert.equal(storage.items.has(TRIP_DRAFT_KEY), false);
    });
  }

  it('a draft stored before `place` existed is still valid', () => {
    const storage = memoryStorage();
    const oldQuery = { ...query };
    delete oldQuery.place;
    storage.setItem(TRIP_DRAFT_KEY, JSON.stringify({ v: 1, query: oldQuery, attractions: [] }));
    assert.deepEqual(readDraft(storage).query, oldQuery);
  });

  it('clearDraft deletes it', () => {
    const storage = memoryStorage();
    writeDraft({ query, attractions: [] }, storage);
    clearDraft(storage);
    assert.equal(readDraft(storage), null);
  });

  it('storage that throws never breaks the page', () => {
    assert.doesNotThrow(() => writeDraft({ query, attractions: [tower] }, throwingStorage));
    assert.equal(readDraft(throwingStorage), null);
    assert.doesNotThrow(() => clearDraft(throwingStorage));
  });

  it('no storage at all', () => {
    assert.doesNotThrow(() => writeDraft({ query, attractions: [] }, null));
    assert.equal(readDraft(null), null);
  });
});

describe('query helpers', () => {
  it('queryFromParams fills missing parameters with empty strings', () => {
    const params = new URLSearchParams('name=Lisbon&lat=38.72&lng=-9.14&start=2027-05-01');
    assert.deepEqual(queryFromParams(params), {
      name: 'Lisbon',
      country: '',
      lat: '38.72',
      lng: '-9.14',
      tz: '',
      start: '2027-05-01',
      end: '',
      place: '',
    });
  });

  it('draftSearch opens the same search again', () => {
    const storage = memoryStorage();
    writeDraft({ query, attractions: [] }, storage);
    const back = queryFromParams(new URLSearchParams(draftSearch(readDraft(storage))));
    assert.deepEqual(back, query);
  });

  it('draftMatches: same place and dates only', () => {
    const draft = { query };
    assert.equal(draftMatches(draft, { ...query }), true);
    assert.equal(draftMatches(draft, { ...query, tz: 'auto', country: '' }), true);
    assert.equal(draftMatches(draft, { ...query, name: 'Porto' }), false);
    assert.equal(draftMatches(draft, { ...query, lat: '41.15' }), false);
    assert.equal(draftMatches(draft, { ...query, end: '2027-05-06' }), false);
  });

  it('tripPayload builds the POST /trips body', () => {
    assert.deepEqual(tripPayload(query, [tower]), {
      destination: {
        name: 'Lisbon',
        country: 'Portugal',
        latitude: 38.72,
        longitude: -9.14,
        placeId: '2267057',
        timezone: 'Europe/Lisbon',
      },
      startDate: '2027-05-01',
      endDate: '2027-05-05',
      notes: '',
      savedAttractions: [
        { xid: 'W123', name: 'Belém Tower', kind: 'towers', latitude: 38.69, longitude: -9.21 },
      ],
    });
    assert.equal(tripPayload({ ...query, country: '' }, []).destination.country, undefined);
  });

  it('tripPayload leaves out a place or time zone the server would reject', () => {
    for (const [place, tz] of [
      ['', 'auto'],
      ['paris', 'Not/AZone'],
      [undefined, ''],
    ]) {
      const { destination } = tripPayload({ ...query, place, tz }, []);
      assert.equal(destination.placeId, undefined);
      assert.equal(destination.timezone, undefined);
    }
  });

  it('draftSearch leaves out an empty place', () => {
    const storage = memoryStorage();
    writeDraft({ query: { ...query, place: '' }, attractions: [] }, storage);
    assert.equal(new URLSearchParams(draftSearch(readDraft(storage))).has('place'), false);
  });
});

describe('draftAction', () => {
  const draft = { query };
  const verified = { emailVerified: true };
  const unverified = { emailVerified: false };

  it('no draft → none', () => {
    assert.equal(draftAction({ draft: null, query, user: verified, now: NOW }), 'none');
  });

  it('a draft for another search → clear, whoever the user is', () => {
    for (const user of [null, unverified, verified]) {
      const other = { ...query, name: 'Porto' };
      assert.equal(draftAction({ draft, query: other, user, now: NOW }), 'clear');
    }
  });

  it('start date passed → passed', () => {
    const late = new Date(2027, 4, 2, 12);
    for (const user of [null, unverified, verified]) {
      assert.equal(draftAction({ draft, query, user, now: late }), 'passed');
    }
  });

  it('starting today is not passed', () => {
    const today = new Date(2027, 4, 1, 0, 5);
    assert.equal(draftAction({ draft, query, user: null, now: today }), 'restore');
  });

  it('guest → restore, unverified → verify, verified → save', () => {
    assert.equal(draftAction({ draft, query, user: null, now: NOW }), 'restore');
    assert.equal(draftAction({ draft, query, user: unverified, now: NOW }), 'verify');
    assert.equal(draftAction({ draft, query, user: verified, now: NOW }), 'save');
  });
});

describe('blocksSaving', () => {
  it('limits, Partner and unverified block Save trip; failures that can be retried do not', () => {
    for (const code of [
      'TRIP_LIMIT_MANUAL',
      'TRIP_LIMIT_AI',
      'TRIP_LIMIT_PLUS',
      'TRIP_LIMIT_OVER_FREE',
      'PARTNER_NO_TRIPS',
      'EMAIL_NOT_VERIFIED',
    ]) {
      assert.equal(blocksSaving(code), true, code);
    }
    for (const code of ['RATE_LIMITED', 'INTERNAL', 'VALIDATION_ERROR', undefined]) {
      assert.equal(blocksSaving(code), false, String(code));
    }
  });
});
