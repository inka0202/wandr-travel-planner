import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chatReducer, initialChat, lastStoredId } from '../src/lib/chatState.js';

const msg = (id, extra = {}) => ({ _id: id, text: `m${id}`, ...extra });
const ids = (state) => state.messages.map((m) => m._id);
const run = (...actions) => actions.reduce(chatReducer, initialChat);

describe('chatReducer', () => {
  it('keeps stored messages in _id order without duplicates across pages', () => {
    const state = run(
      { type: 'loaded', messages: [msg('b'), msg('c')], hasOlder: true, hasNewer: false },
      { type: 'older', messages: [msg('a'), msg('b')], hasMore: false },
      { type: 'incoming', message: msg('d') },
      { type: 'incoming', message: msg('d') },
      { type: 'newer', messages: [msg('c'), msg('e')], hasMore: false },
    );
    assert.deepEqual(ids(state), ['a', 'b', 'c', 'd', 'e']);
    assert.equal(state.hasOlder, false);
    assert.equal(lastStoredId(state), 'e');
  });

  it('an own message: pending, then acked → stored once', () => {
    const state = run(
      { type: 'pending', clientId: 'u1', text: 'hi', createdAt: 't' },
      { type: 'acked', clientId: 'u1', message: msg('a', { clientId: 'u1' }) },
    );
    assert.deepEqual(state.pending, []);
    assert.deepEqual(ids(state), ['a']);
  });

  it('the broadcast arriving before the ack also replaces the pending copy', () => {
    const state = run(
      { type: 'pending', clientId: 'u1', text: 'hi', createdAt: 't' },
      { type: 'incoming', message: msg('a', { clientId: 'u1' }) },
      { type: 'acked', clientId: 'u1', message: msg('a', { clientId: 'u1' }) },
    );
    assert.deepEqual(state.pending, []);
    assert.deepEqual(ids(state), ['a']);
  });

  it('a stored copy found while catching up replaces a pending one', () => {
    const state = run(
      { type: 'loaded', messages: [], hasOlder: false, hasNewer: false },
      { type: 'pending', clientId: 'u1', text: 'hi', createdAt: 't' },
      { type: 'failed', clientId: 'u1' },
      { type: 'newer', messages: [msg('a', { clientId: 'u1' })], hasMore: false },
    );
    assert.deepEqual(state.pending, []);
  });

  it('failed → "Not sent", retry → sending again, dropped → gone', () => {
    let state = run(
      { type: 'pending', clientId: 'u1', text: 'hi', createdAt: 't' },
      { type: 'failed', clientId: 'u1' },
    );
    assert.equal(state.pending[0].status, 'failed');
    state = chatReducer(state, { type: 'retry', clientId: 'u1' });
    assert.equal(state.pending[0].status, 'sending');
    state = chatReducer(state, { type: 'dropped', clientId: 'u1' });
    assert.deepEqual(state.pending, []);
  });

  it('opened in the middle of the history: live messages wait for the newer pages', () => {
    const state = run(
      { type: 'loaded', messages: [msg('b')], hasOlder: true, hasNewer: true },
      { type: 'incoming', message: msg('z') },
    );
    assert.deepEqual(ids(state), ['b']);
  });

  it('a reload of the newest page keeps own messages that are still sending', () => {
    const state = run(
      { type: 'pending', clientId: 'u1', text: 'hi', createdAt: 't' },
      { type: 'loaded', messages: [msg('a')], hasOlder: false, hasNewer: false },
    );
    assert.equal(state.pending.length, 1);
  });
});
