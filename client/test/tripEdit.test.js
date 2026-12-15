import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {
  editStateFrom,
  isDirty,
  tripEditReducer,
  updatePayload,
  validateEdit,
} from '../src/lib/tripEdit.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const LIMITS = {
  tripTitleMaxChars: 100,
  tripNotesMaxChars: 1000,
  tripMaxDays: 30,
  tripMaxYearsAhead: 2,
  attractionsPerTrip: 50,
};

const place = (i) => ({ xid: `N${i}`, name: `Place ${i}`, latitude: 1, longitude: 2, rate: 3 });

const trip = {
  title: 'Lisbon spring',
  destination: { name: 'Lisbon' },
  startDate: '2027-05-01T00:00:00.000Z',
  endDate: '2027-05-05T00:00:00.000Z',
  notes: 'Pack light',
  savedAttractions: [place(1), place(2), place(3)],
};
const original = editStateFrom(trip);
const NOW = new Date(2027, 3, 1, 12); // 1 Apr 2027

const run = (state, ...actions) => actions.reduce(tripEditReducer, state);

describe('editStateFrom', () => {
  it('takes the editable fields, dates as YYYY-MM-DD', () => {
    assert.equal(original.title, 'Lisbon spring');
    assert.equal(original.startDate, '2027-05-01');
    assert.equal(original.endDate, '2027-05-05');
    assert.deepEqual(
      original.attractions.map((a) => a.xid),
      ['N1', 'N2', 'N3'],
    );
    assert.equal('rate' in original.attractions[0], false);
  });

  it('a trip without a title starts with the destination name', () => {
    assert.equal(editStateFrom({ ...trip, title: undefined }).title, 'Lisbon');
  });
});

describe('tripEditReducer', () => {
  it('add: to the end, never twice, never over the limit', () => {
    const added = run(original, { type: 'add', attraction: place(4), max: 50 });
    assert.deepEqual(
      added.attractions.map((a) => a.xid),
      ['N1', 'N2', 'N3', 'N4'],
    );
    assert.equal(run(added, { type: 'add', attraction: place(4), max: 50 }), added);
    assert.equal(run(original, { type: 'add', attraction: place(9), max: 3 }), original);
  });

  it('remove', () => {
    const removed = run(original, { type: 'remove', xid: 'N2' });
    assert.deepEqual(
      removed.attractions.map((a) => a.xid),
      ['N1', 'N3'],
    );
  });

  it('move: up, down, by drag, and nothing past the edges', () => {
    const ids = (s) => s.attractions.map((a) => a.xid);
    assert.deepEqual(ids(run(original, { type: 'move', from: 1, to: 0 })), ['N2', 'N1', 'N3']);
    assert.deepEqual(ids(run(original, { type: 'move', from: 1, to: 2 })), ['N1', 'N3', 'N2']);
    assert.deepEqual(ids(run(original, { type: 'move', from: 0, to: 2 })), ['N2', 'N3', 'N1']);
    assert.equal(run(original, { type: 'move', from: 0, to: -1 }), original);
    assert.equal(run(original, { type: 'move', from: 2, to: 3 }), original);
  });

  it('reset', () => {
    const changed = run(original, { type: 'set', field: 'title', value: 'X' });
    assert.equal(run(changed, { type: 'reset', state: original }), original);
  });
});

describe('isDirty', () => {
  it('false until something changes, true for any field or the order', () => {
    assert.equal(isDirty(original, original), false);
    assert.equal(
      isDirty(run(original, { type: 'set', field: 'notes', value: '' }), original),
      true,
    );
    assert.equal(isDirty(run(original, { type: 'move', from: 0, to: 1 }), original), true);
    const back = run(original, { type: 'move', from: 0, to: 1 }, { type: 'move', from: 1, to: 0 });
    assert.equal(isDirty(back, original), false);
  });
});

describe('validateEdit', () => {
  const errorsOf = (changes, base = original, now = NOW) =>
    validateEdit({ ...base, ...changes }, base, LIMITS, now);

  it('no errors for the loaded trip', () => {
    assert.deepEqual(errorsOf({}), {});
  });

  it('title: M44 when empty or only spaces, M44a over the limit', () => {
    assert.equal(errorsOf({ title: '' }).title, M.M44);
    assert.equal(errorsOf({ title: '   ' }).title, M.M44);
    assert.equal(errorsOf({ title: 'x'.repeat(101) }).title, M.M44a(100));
    assert.equal(errorsOf({ title: ` ${'x'.repeat(100)} ` }).title, undefined);
  });

  it('notes: M44b over the limit, spaces around them not counted', () => {
    assert.equal(errorsOf({ notes: 'x'.repeat(1001) }).notes, M.M44b(1000));
    assert.equal(errorsOf({ notes: `  ${'x'.repeat(1000)}  ` }).notes, undefined);
  });

  it('dates: M45, M45a, M45c, and a missing date blocks saving', () => {
    assert.equal(errorsOf({ startDate: '2027-05-05', endDate: '2027-05-01' }).dates, M.M45);
    assert.equal(errorsOf({ startDate: '2027-05-01', endDate: '2027-05-31' }).dates, M.M45a(30));
    assert.equal(errorsOf({ startDate: '2027-05-01', endDate: '2027-05-30' }).dates, undefined);
    assert.equal(errorsOf({ startDate: '2030-01-01', endDate: '2030-01-02' }).dates, M.M45c(2));
    assert.equal(errorsOf({ endDate: '' }).datesMissing, true);
  });

  const originalTz = process.env.TZ;
  after(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
    it(`M45b only when the start changes into the past (TZ=${zone})`, () => {
      process.env.TZ = zone;
      const late = new Date(2027, 4, 10, 12); // 10 May 2027: the trip has passed
      assert.equal(errorsOf({ notes: 'memories' }, original, late).dates, undefined);
      assert.equal(errorsOf({ startDate: '2027-05-02' }, original, late).dates, M.M45b);
      assert.equal(
        errorsOf({ startDate: '2027-05-10', endDate: '2027-05-12' }, original, late).dates,
        undefined,
      );
    });
  }
});

describe('updatePayload', () => {
  it('sends the whole state with the version, title and notes trimmed', () => {
    const state = { ...original, title: '  New  ', notes: ' x ' };
    assert.deepEqual(updatePayload(state, 4), {
      version: 4,
      title: 'New',
      startDate: '2027-05-01',
      endDate: '2027-05-05',
      notes: 'x',
      savedAttractions: original.attractions,
    });
  });
});
