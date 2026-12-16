import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import {
  buildRows,
  countChars,
  daySeparator,
  inputState,
  senderLabel,
  unreadLabel,
} from '../src/lib/chat.js';
import { MESSAGES as M } from '../src/lib/messages.js';

const originalTz = process.env.TZ;
after(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe('input', () => {
  const limits = { maxChars: 1000, counterFrom: 900 };

  it('counts the trimmed UTF-16 length, as the server does', () => {
    assert.equal(countChars('  hi \n'), 2);
    assert.equal(countChars('😀'), 2);
  });

  it('shows the counter from 900, refuses empty and over 1,000', () => {
    assert.deepEqual(inputState('   ', limits), {
      count: 0,
      showCounter: false,
      tooLong: false,
      canSend: false,
    });
    assert.equal(inputState('a'.repeat(899), limits).showCounter, false);
    assert.equal(inputState('a'.repeat(900), limits).showCounter, true);
    assert.equal(inputState(` ${'a'.repeat(1000)} `, limits).canSend, true);
    assert.deepEqual(
      [inputState('a'.repeat(1001), limits).tooLong, inputState('a'.repeat(1001), limits).canSend],
      [true, false],
    );
  });
});

describe('labels', () => {
  it('unread: the number, or "99+" above the maximum', () => {
    assert.equal(unreadLabel(5, 99), '5');
    assert.equal(unreadLabel(99, 99), '99');
    assert.equal(unreadLabel(100, 99), '99+');
  });

  it('senders by status, "A Wandr user" without a name', () => {
    assert.equal(senderLabel({ name: 'Ola', status: 'member' }), 'Ola');
    assert.equal(senderLabel({ name: null, status: 'member' }), 'A Wandr user');
    assert.equal(senderLabel({ name: 'Ola', status: 'removed' }), 'Ola (removed from the trip)');
    assert.equal(senderLabel({ name: null, status: 'left' }), 'A Wandr user (left the trip)');
    assert.equal(senderLabel({ id: null, name: null, status: 'deleted' }), M.CHAT_DELETED_USER);
    assert.equal(senderLabel({ name: null, status: 'unknown' }), 'A Wandr user');
  });
});

for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
  describe(`day separators in TZ=${zone}`, () => {
    it('Today, Yesterday, then en-US weekday dates, the year only if not this year', () => {
      process.env.TZ = zone;
      const now = new Date(2026, 11, 16, 0, 30);
      assert.equal(daySeparator(new Date(2026, 11, 16, 0, 1), now), 'Today');
      assert.equal(daySeparator(new Date(2026, 11, 15, 23, 59), now), 'Yesterday');
      assert.equal(daySeparator(new Date(2026, 11, 14, 12), now), 'Mon, Dec 14');
      assert.equal(daySeparator(new Date(2025, 11, 14, 12), now), 'Sun, Dec 14, 2025');
    });

    it('a new day starts a new separator and a new name', () => {
      process.env.TZ = zone;
      const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
      const msg = (id, createdAt, sender = 'a') => ({
        _id: id,
        kind: 'user',
        createdAt,
        sender: { id: sender, name: sender, status: 'member' },
      });
      const rows = buildRows([msg('1', at(15, 23, 58)), msg('2', at(16, 0, 1))], {
        myId: 'me',
        now: new Date(2026, 11, 16, 12),
      });
      assert.deepEqual(
        rows.map((r) => (r.type === 'message' ? `${r.message._id}:${r.showName}` : r.label)),
        ['Yesterday', '1:true', 'Today', '2:true'],
      );
    });
  });
}

describe('buildRows', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const at = (minutes) =>
    new Date(now.getTime() - 60 * 60 * 1000 + minutes * 60 * 1000).toISOString();
  const user = (id, sender, minutes) => ({
    _id: id,
    kind: 'user',
    createdAt: at(minutes),
    sender: { id: sender, name: sender, status: 'member' },
  });
  const names = (rows) =>
    rows.filter((r) => r.type === 'message').map((r) => `${r.message._id}:${r.showName}:${r.own}`);

  it('groups one sender within 5 minutes; own messages never show a name', () => {
    const rows = buildRows(
      [
        user('1', 'ola', 0),
        user('2', 'ola', 4),
        user('3', 'ola', 10),
        user('4', 'me', 11),
        user('5', 'me', 12),
        user('6', 'ola', 13),
      ],
      { myId: 'me', now },
    );
    assert.deepEqual(names(rows), [
      '1:true:false',
      '2:false:false',
      '3:true:false',
      '4:false:true',
      '5:false:true',
      '6:true:false',
    ]);
  });

  it('puts the divider above the first unread message and restarts the group there', () => {
    const rows = buildRows([user('1', 'ola', 0), user('2', 'ola', 1)], {
      myId: 'me',
      firstUnreadId: '2',
      now,
    });
    assert.deepEqual(
      rows.map((r) => r.type),
      ['day', 'message', 'divider', 'message'],
    );
    assert.equal(rows[3].showName, true);
  });

  it('system messages and deleted users never group', () => {
    const system = { _id: '2', kind: 'system', createdAt: at(1), sender: null };
    const deleted = (id, m) => ({
      _id: id,
      kind: 'user',
      createdAt: at(m),
      sender: { id: null, name: null, status: 'deleted' },
    });
    const rows = buildRows([user('1', 'ola', 0), system, deleted('3', 2), deleted('4', 3)], {
      myId: 'me',
      now,
    });
    assert.deepEqual(names(rows), [
      '1:true:false',
      '2:false:false',
      '3:true:false',
      '4:true:false',
    ]);
  });
});
