import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Message from '../src/models/Message.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { PASSWORD } from './helpers/users.js';
import { createStripeStub } from './helpers/stripeStub.js';
import { chatHelpers, emit, nextEvent, quietFor, say, codeOf } from './helpers/chat.js';

const ctx = await startTestApp({ sockets: true });
const { newUser, plusUser, dbTrip, sharedTrip, connect, joined, closeAll } = chatHelpers(
  ctx,
  ipFactory(24),
  'live',
);
const { syncCustomer } = await import('../src/services/billingService.js');

after(() => ctx.stop());
afterEach(() => {
  closeAll();
  mock.restoreAll();
  assertNoRealFetch();
});

const editBody = (trip, overrides = {}) => ({
  version: trip.version,
  title: trip.title,
  startDate: new Date(trip.startDate).toISOString().slice(0, 10),
  endDate: new Date(trip.endDate).toISOString().slice(0, 10),
  notes: '',
  savedAttractions: [],
  ...overrides,
});

describe('losing access', () => {
  it('remove: chat:removed to the removed user only, then their send is refused', async () => {
    const { owner, editor, viewer, tripId } = await sharedTrip();
    const removedSocket = await joined(editor, tripId);
    const otherSocket = await joined(viewer, tripId);

    const removed = nextEvent(removedSocket, 'chat:removed');
    assert.equal((await owner.delete(`/api/trips/${tripId}/members/${editor.id}`)).status, 204);
    assert.deepEqual(await removed, { tripId });
    await quietFor(otherSocket, 'chat:removed');

    // Out of the room: the next message doesn't reach them.
    const ownerSocket = await joined(owner, tripId);
    await say(ownerSocket, tripId, 'after removal');
    await quietFor(removedSocket, 'chat:message');
    assert.equal(codeOf(await say(removedSocket, tripId, 'still here?')), 'TRIP_NOT_FOUND');
  });

  it('leave: chat:removed to every tab of the user who left', async () => {
    const { viewer, tripId } = await sharedTrip();
    const tabA = await joined(viewer, tripId);
    const tabB = await joined(viewer, tripId);
    const both = Promise.all([nextEvent(tabA, 'chat:removed'), nextEvent(tabB, 'chat:removed')]);
    assert.equal((await viewer.post(`/api/trips/${tripId}/leave`)).status, 204);
    await both;
  });

  it('trip deleted: trip:deleted to the room, and its messages are gone', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    const viewerSocket = await joined(viewer, tripId);
    await say(viewerSocket, tripId, 'bye');
    const deleted = nextEvent(viewerSocket, 'trip:deleted');
    assert.equal((await owner.delete(`/api/trips/${tripId}`)).status, 204);
    assert.deepEqual(await deleted, { tripId });
    assert.equal(await Message.countDocuments({ trip: tripId }), 0);
  });

  it('a member deletes their account: their sockets close, their messages show "Deleted user"', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    const viewerSocket = await joined(viewer, tripId);
    const ack = await say(viewerSocket, tripId, 'my last words');
    const closed = nextEvent(viewerSocket, 'disconnect');

    const res = await viewer.delete('/api/account', { password: PASSWORD });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(await closed, 'io server disconnect');
    assert.equal((await Message.findById(ack.message._id).lean()).sender, null);

    const { messages } = (await owner.get(`/api/trips/${tripId}/messages`)).body;
    assert.deepEqual(messages[0].sender, { id: null, name: null, status: 'deleted' });
  });

  it('the owner deletes their account: members get trip:deleted', async () => {
    const { owner, editor, tripId } = await sharedTrip();
    const editorSocket = await joined(editor, tripId);
    const deleted = nextEvent(editorSocket, 'trip:deleted');
    const stub = createStripeStub();
    stub.install();
    assert.equal((await owner.delete('/api/account', { password: PASSWORD })).status, 200);
    assert.deepEqual(await deleted, { tripId });
    assert.equal(await Trip.exists({ _id: tripId }), null);
  });
});

describe('trip:updated', () => {
  it('a save sends the new version to the room', async () => {
    const { owner, viewer, trip, tripId } = await sharedTrip();
    const viewerSocket = await joined(viewer, tripId);
    const updated = nextEvent(viewerSocket, 'trip:updated');
    const res = await owner.patch(`/api/trips/${tripId}`, editBody(trip, { title: 'New title' }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await updated, { tripId, version: trip.version + 1 });
  });

  it('a refused save sends nothing', async () => {
    const { viewer, trip, tripId } = await sharedTrip();
    const watcher = await joined(viewer, tripId);
    assert.equal((await viewer.patch(`/api/trips/${tripId}`, editBody(trip))).status, 403);
    await quietFor(watcher, 'trip:updated');
  });
});

describe('chat:state when the owner’s plan changes', () => {
  const subscribed = async ({ active }) => {
    const stub = createStripeStub();
    const customer = stub.addCustomer({});
    if (active) stub.addSubscription({ customer: customer.id });
    const owner = await newUser({
      'stripe.customerId': customer.id,
      'stripe.status': active ? 'canceled' : 'active',
    });
    const friend = await newUser();
    const trip = await dbTrip(owner, [[friend, 'viewer']]);
    const solo = await dbTrip(owner);
    stub.install();
    return { owner, friend, customer, tripId: String(trip._id), soloId: String(solo._id) };
  };

  it('Plus ends: open chats turn read-only at once and sends are refused', async () => {
    const { friend, customer, tripId } = await subscribed({ active: false });
    const socket = await joined(friend, tripId);
    const state = nextEvent(socket, 'chat:state');
    assert.equal(await syncCustomer(customer.id), 'free');
    assert.deepEqual(await state, { tripId, readOnly: true });
    assert.equal(codeOf(await say(socket, tripId, 'hi')), 'CHAT_READ_ONLY');
  });

  it('Plus starts again: open chats turn writable', async () => {
    const { friend, customer, tripId } = await subscribed({ active: true });
    const socket = await joined(friend, tripId);
    const state = nextEvent(socket, 'chat:state');
    assert.equal(await syncCustomer(customer.id), 'plus');
    assert.deepEqual(await state, { tripId, readOnly: false });
    assert.ok((await say(socket, tripId, 'hi')).message);
  });

  it('no change of Plus: nothing is sent', async () => {
    const owner = await plusUser();
    const stub = createStripeStub();
    const customer = stub.addCustomer({});
    stub.addSubscription({ customer: customer.id });
    await User.updateOne({ _id: owner.id }, { $set: { 'stripe.customerId': customer.id } });
    const friend = await newUser();
    const trip = await dbTrip(owner, [[friend, 'viewer']]);
    stub.install();
    const socket = await joined(friend, String(trip._id));
    assert.equal(await syncCustomer(customer.id), 'plus');
    await quietFor(socket, 'chat:state');
  });
});

describe('chat:leave', () => {
  it('leaves the room', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    const viewerSocket = await joined(viewer, tripId);
    assert.deepEqual(await emit(viewerSocket, 'chat:leave', { tripId }), { ok: true });
    await say(await joined(owner, tripId), tripId, 'anyone?');
    await quietFor(viewerSocket, 'chat:message');
  });

  it('a socket that never joined gets nothing', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    const idle = await connect(viewer);
    await say(await joined(owner, tripId), tripId, 'hello');
    await quietFor(idle, 'chat:message');
  });
});
