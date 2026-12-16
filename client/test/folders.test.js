import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  groupTrips,
  nameError,
  readCollapsed,
  sortFolders,
  writeCollapsed,
} from '../src/lib/folders.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const folder = (_id, name) => ({ _id, name });
const trip = (_id, folderId = null) => ({ _id, folderId });

describe('sortFolders', () => {
  it('A–Z ignoring case and accents, names that differ only in case side by side', () => {
    const sorted = sortFolders([
      folder('1', 'weekend ideas'),
      folder('2', 'Summer 2027'),
      folder('3', 'Ébauche'),
      folder('4', 'summer 2027'),
      folder('5', 'Done'),
    ]);
    assert.deepEqual(
      sorted.map((f) => f.name),
      ['Done', 'Ébauche', 'Summer 2027', 'summer 2027', 'weekend ideas'],
    );
  });

  it("doesn't change the list it was given", () => {
    const list = [folder('1', 'B'), folder('2', 'A')];
    sortFolders(list);
    assert.deepEqual(
      list.map((f) => f.name),
      ['B', 'A'],
    );
  });
});

describe('groupTrips', () => {
  it('one section per folder A–Z, trips in list order, the rest in Unsorted', () => {
    const { sections, unsorted } = groupTrips(
      [trip('t1', 'b'), trip('t2'), trip('t3', 'a'), trip('t4', 'b')],
      [folder('b', 'Weekend'), folder('a', 'Summer'), folder('c', 'Empty')],
    );
    assert.deepEqual(
      sections.map((s) => [s.folder.name, s.trips.map((t) => t._id)]),
      [
        ['Empty', []],
        ['Summer', ['t3']],
        ['Weekend', ['t1', 't4']],
      ],
    );
    assert.deepEqual(
      unsorted.map((t) => t._id),
      ['t2'],
    );
  });

  it("a trip in a folder that isn't listed (deleted meanwhile) is Unsorted", () => {
    const { unsorted } = groupTrips([trip('t1', 'gone')], [folder('a', 'Summer')]);
    assert.deepEqual(
      unsorted.map((t) => t._id),
      ['t1'],
    );
  });

  it('a trip without folderId (Free list) is Unsorted', () => {
    assert.equal(groupTrips([{ _id: 't1' }], []).unsorted.length, 1);
  });
});

describe('nameError', () => {
  it('empty or spaces → M73; over the limit after trimming → M73a; otherwise none', () => {
    assert.equal(nameError('', 60), M.M73);
    assert.equal(nameError('   ', 60), M.M73);
    assert.equal(nameError('x'.repeat(61), 60), M.M73a(60));
    assert.equal(nameError(` ${'x'.repeat(60)} `, 60), null);
    assert.equal(nameError('Unsorted', 60), null, 'reserved names are the server’s call');
  });
});

const memoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
  };
};

describe('collapsed sections', () => {
  it('are remembered per user', () => {
    const storage = memoryStorage();
    writeCollapsed('u1', new Set(['a', 'unsorted']), storage);
    assert.deepEqual([...readCollapsed('u1', storage)], ['a', 'unsorted']);
    assert.deepEqual([...readCollapsed('u2', storage)], []);
  });

  it('storage that throws or holds junk → every section expanded, no error', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.deepEqual([...readCollapsed('u1', throwing)], []);
    assert.doesNotThrow(() => writeCollapsed('u1', new Set(['a']), throwing));
    assert.deepEqual([...readCollapsed('u1', null)], []);

    const junk = memoryStorage();
    junk.setItem('wandr.collapsedFolders.u1', '{not json');
    assert.deepEqual([...readCollapsed('u1', junk)], []);
    junk.setItem('wandr.collapsedFolders.u1', '{"a":1}');
    assert.deepEqual([...readCollapsed('u1', junk)], []);
  });
});
