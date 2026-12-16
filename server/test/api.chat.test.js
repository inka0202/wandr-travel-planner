import { describe, it, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Trip from '../src/models/Trip.js';
import User from '../src/models/User.js';
import Message from '../src/models/Message.js';
import { BURST, LIMITS } from '../src/config/plans.js';
import { startTestApp, assertNoRealFetch, ipFactory } from './helpers/testApp.js';
import { brevoAccepted } from './helpers/users.js';
import {
  chatHelpers,
  emit,
  nextEvent,
  quietFor,
  say,
  codeOf,
  addMessages,
} from './helpers/chat.js';

const ctx = await startTestApp({ sockets: true });
const nextIp = ipFactory(23);
const { newUser, plusUser, dbTrip, sharedTrip, connect, joined, unreadOf, closeAll } = chatHelpers(
  ctx,
  nextIp,
  'chat',
);

after(() => ctx.stop());
afterEach(() => {
  closeAll();
  mock.restoreAll();
  assertNoRealFetch();
});

describe('Socket.IO handshake', () => {
  it('refuses a missing or invalid token with UNAUTHORIZED', async () => {
    await assert.rejects(ctx.connect({ token: undefined, ip: nextIp() }), /UNAUTHORIZED/);
    await assert.rejects(ctx.connect({ token: 'nope', ip: nextIp() }), /UNAUTHORIZED/);
  });

  it('refuses a deleted-in-progress account', async () => {
    const user = await newUser({ deletingAt: new Date() });
    await assert.rejects(connect(user), /UNAUTHORIZED/);
  });

  it(`allows ${BURST.socketConnect.limit} connections a minute per IP, then RATE_LIMITED`, async () => {
    const user = await newUser();
    for (let i = 0; i < BURST.socketConnect.limit; i++) {
      (await connect(user)).close();
    }
    await assert.rejects(connect(user), /RATE_LIMITED/);
    await assert.doesNotReject(
      ctx.connect({ token: user.token, ip: nextIp() }).then((s) => s.close()),
    );
  });

  it(`stops the oldest of more than ${LIMITS.socketsPerUser} connections with session:replaced`, async () => {
    const user = await newUser();
    const sockets = [];
    for (let i = 0; i < LIMITS.socketsPerUser; i++) sockets.push(await connect(user));
    const replaced = nextEvent(sockets[0], 'session:replaced');
    const closed = nextEvent(sockets[0], 'disconnect');
    await connect(user);
    await replaced;
    assert.equal(await closed, 'io server disconnect');
    assert.ok(sockets.slice(1).every((s) => s.connected));
  });
});

describe('chat:join', () => {
  it('lets every member join; a non-member gets TRIP_NOT_FOUND', async () => {
    const { owner, editor, viewer, tripId } = await sharedTrip();
    for (const user of [owner, editor, viewer]) {
      const ack = await emit(await connect(user), 'chat:join', { tripId });
      assert.deepEqual(ack, { ok: true, readOnly: false });
    }
    const stranger = await newUser();
    const ack = await emit(await connect(stranger), 'chat:join', { tripId });
    assert.equal(codeOf(ack), 'TRIP_NOT_FOUND');
  });

  it('says readOnly when the owner is not on Plus', async () => {
    const owner = await newUser();
    const friend = await newUser();
    const trip = await dbTrip(owner, [[friend, 'viewer']]);
    const ack = await emit(await connect(friend), 'chat:join', { tripId: String(trip._id) });
    assert.deepEqual(ack, { ok: true, readOnly: true });
  });

  it('refuses a malformed payload', async () => {
    const socket = await connect(await newUser());
    assert.equal(
      codeOf(await emit(socket, 'chat:join', { tripId: 'aaaaaaaaaaaa' })),
      'VALIDATION_ERROR',
    );
    assert.equal(codeOf(await emit(socket, 'chat:join', 'x')), 'VALIDATION_ERROR');
  });
});

describe('chat:send', () => {
  it('stores the message and sends it once to everyone in the room, the sender included', async () => {
    const { owner, editor, viewer, tripId } = await sharedTrip();
    const ownerSocket = await joined(owner, tripId);
    const viewerSocket = await joined(viewer, tripId);
    const editorSocket = await connect(editor); // not joined: gets nothing

    const toViewer = nextEvent(viewerSocket, 'chat:message');
    const toOwner = nextEvent(ownerSocket, 'chat:message');
    const ack = await say(viewerSocket, tripId, '  Museum on Saturday?\nIt may rain.  ');

    assert.equal(ack.message.text, 'Museum on Saturday?\nIt may rain.');
    assert.deepEqual(ack.message.sender, { id: viewer.id, name: viewer.name, status: 'member' });
    const broadcast = await toOwner;
    assert.equal(broadcast.tripId, tripId);
    assert.deepEqual(broadcast.message, (await toViewer).message);
    assert.equal(broadcast.message._id, ack.message._id);
    await quietFor(editorSocket, 'chat:message');
  });

  it('lets a Free viewer write in a Plus owner trip', async () => {
    const { viewer, tripId } = await sharedTrip();
    const ack = await say(await joined(viewer, tripId), tripId, 'hi');
    assert.ok(ack.message?._id);
  });

  it('refuses every member with CHAT_READ_ONLY when the owner is not on Plus', async () => {
    const owner = await newUser();
    const friend = await newUser();
    const trip = await dbTrip(owner, [[friend, 'editor']]);
    const tripId = String(trip._id);
    for (const user of [owner, friend]) {
      assert.equal(codeOf(await say(await connect(user), tripId, 'hi')), 'CHAT_READ_ONLY');
    }
    assert.equal(await Message.countDocuments({ trip: tripId }), 0);
  });

  it('refuses a non-member with TRIP_NOT_FOUND', async () => {
    const { tripId } = await sharedTrip();
    const stranger = await newUser();
    assert.equal(codeOf(await say(await connect(stranger), tripId, 'hi')), 'TRIP_NOT_FOUND');
  });

  it('needs a display name (NAME_REQUIRED), also after it was cleared', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    await User.updateOne({ _id: viewer.id }, { $set: { displayName: null } });
    const socket = await joined(viewer, tripId);
    assert.equal(codeOf(await say(socket, tripId, 'hi')), 'NAME_REQUIRED');

    await owner.patch('/api/account', { displayName: null });
    assert.equal(codeOf(await say(await joined(owner, tripId), tripId, 'hi')), 'NAME_REQUIRED');
  });

  it('takes 1–1,000 characters after trimming, counted in UTF-16 units', async () => {
    const { owner, tripId } = await sharedTrip();
    const socket = await joined(owner, tripId);
    const max = LIMITS.chatMessageMaxChars;
    assert.equal(codeOf(await say(socket, tripId, '')), 'VALIDATION_ERROR');
    assert.equal(codeOf(await say(socket, tripId, '   \n ')), 'VALIDATION_ERROR');
    assert.ok((await say(socket, tripId, `  ${'a'.repeat(max)}  `)).message);
    assert.equal(codeOf(await say(socket, tripId, 'a'.repeat(max + 1))), 'VALIDATION_ERROR');
    // An emoji is 2 UTF-16 units, as the client counts it.
    assert.ok((await say(socket, tripId, '😀'.repeat(max / 2))).message);
    assert.equal(codeOf(await say(socket, tripId, `a${'😀'.repeat(max / 2)}`)), 'VALIDATION_ERROR');
  });

  it('stores text that looks like HTML exactly as typed', async () => {
    const { owner, tripId } = await sharedTrip();
    const text = '<script>alert(1)</script> <b>bold</b> &amp;';
    const ack = await say(await joined(owner, tripId), tripId, text);
    assert.equal(ack.message.text, text);
    assert.equal((await Message.findById(ack.message._id).lean()).text, text);
  });

  it('refuses a missing or malformed clientId', async () => {
    const { owner, tripId } = await sharedTrip();
    const socket = await joined(owner, tripId);
    assert.equal(
      codeOf(await emit(socket, 'chat:send', { tripId, text: 'hi' })),
      'VALIDATION_ERROR',
    );
    assert.equal(codeOf(await say(socket, tripId, 'hi', 'not-a-uuid')), 'VALIDATION_ERROR');
  });

  it('stores a Retry with the same clientId once and broadcasts it once', async () => {
    const { owner, viewer, tripId } = await sharedTrip();
    const socket = await joined(owner, tripId);
    const watcher = await joined(viewer, tripId);
    const clientId = crypto.randomUUID();

    const first = nextEvent(watcher, 'chat:message');
    const a = await say(socket, tripId, 'once', clientId);
    await first;
    const b = await say(socket, tripId, 'once', clientId);
    assert.equal(a.message._id, b.message._id);
    assert.equal(b.message.clientId, clientId);
    await quietFor(watcher, 'chat:message');
    assert.equal(await Message.countDocuments({ trip: tripId }), 1);
  });

  it(`refuses message ${BURST.chatSend.limit + 1} within the window with CHAT_RATE_LIMITED`, async () => {
    const { owner, tripId } = await sharedTrip();
    const socket = await joined(owner, tripId);
    for (let i = 0; i < BURST.chatSend.limit; i++) {
      assert.ok((await say(socket, tripId, `m${i}`)).message);
    }
    assert.equal(codeOf(await say(socket, tripId, 'one too many')), 'CHAT_RATE_LIMITED');
  });

  it('applies a password change to the next send on an open connection', async () => {
    const { owner, tripId } = await sharedTrip();
    const socket = await joined(owner, tripId);
    await User.updateOne({ _id: owner.id }, { $inc: { tokenVersion: 1 } });
    assert.equal(codeOf(await say(socket, tripId, 'hi')), 'INVALID_TOKEN');
  });

  it('ignores unknown events', async () => {
    const socket = await connect(await newUser());
    socket.emit('admin:readAll', {});
    await quietFor(socket, 'chat:message');
    assert.ok(socket.connected);
  });
});

describe('GET /trips/:id/messages', () => {
  it('answers members only; a non-member gets 404 TRIP_NOT_FOUND', async () => {
    const { viewer, trip } = await sharedTrip();
    await addMessages(trip._id, 1);
    assert.equal((await viewer.get(`/api/trips/${trip._id}/messages`)).status, 200);
    const stranger = await newUser();
    const res = await stranger.get(`/api/trips/${trip._id}/messages`);
    assert.deepEqual([res.status, res.body.error.code], [404, 'TRIP_NOT_FOUND']);
  });

  it(`pages ${LIMITS.chatPageSize} at a time, oldest first, with before=`, async () => {
    const { owner, trip } = await sharedTrip();
    await addMessages(trip._id, LIMITS.chatPageSize + 10);
    const first = (await owner.get(`/api/trips/${trip._id}/messages`)).body;
    assert.equal(first.messages.length, LIMITS.chatPageSize);
    assert.equal(first.hasMore, true);
    assert.equal(first.messages[0].text, 'm11');
    assert.equal(first.messages.at(-1).text, `m${LIMITS.chatPageSize + 10}`);

    const older = (
      await owner.get(`/api/trips/${trip._id}/messages?before=${first.messages[0]._id}`)
    ).body;
    assert.deepEqual(
      older.messages.map((m) => m.text),
      Array.from({ length: 10 }, (_, i) => `m${i + 1}`),
    );
    assert.equal(older.hasMore, false);
  });

  it(`returns up to ${LIMITS.chatCatchUpMax} newer messages with after=, then hasMore`, async () => {
    const { owner, trip } = await sharedTrip();
    const [anchor] = await addMessages(trip._id, 1);
    await addMessages(trip._id, LIMITS.chatCatchUpMax + 5);

    const page1 = (await owner.get(`/api/trips/${trip._id}/messages?after=${anchor._id}`)).body;
    assert.equal(page1.messages.length, LIMITS.chatCatchUpMax);
    assert.equal(page1.hasMore, true);
    const page2 = (
      await owner.get(`/api/trips/${trip._id}/messages?after=${page1.messages.at(-1)._id}`)
    ).body;
    assert.equal(page2.messages.length, 5);
    assert.equal(page2.hasMore, false);
    const ids = [...page1.messages, ...page2.messages].map((m) => m._id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids, [...ids].sort());
  });

  it('refuses before and after together, and malformed ids', async () => {
    const { owner, trip } = await sharedTrip();
    const id = '0'.repeat(24);
    for (const query of [`before=${id}&after=${id}`, 'before=1', 'after=x']) {
      const res = await owner.get(`/api/trips/${trip._id}/messages?${query}`);
      assert.deepEqual([res.status, res.body.error.code], [400, 'VALIDATION_ERROR'], query);
    }
  });

  it('labels senders: member, removed, left, deleted, unknown and system', async () => {
    const { owner, editor, viewer, trip, tripId } = await sharedTrip();
    const gone = await newUser();
    const nameless = await newUser({ displayName: null });
    await Trip.updateOne(
      { _id: trip._id },
      {
        $push: {
          members: { user: nameless.id, role: 'viewer', addedAt: new Date() },
          formerMembers: { user: gone.id, name: null, reason: 'left', at: new Date() },
        },
      },
    );
    const unknown = await newUser();
    const at = (sender, text, kind = 'user') => ({ trip: tripId, sender, kind, text });
    await Message.insertMany([
      at(owner.id, 'owner'),
      at(editor.id, 'editor'),
      at(viewer.id, 'viewer'),
      at(gone.id, 'gone'),
      at(nameless.id, 'nameless'),
      at(null, 'deleted'),
      at(unknown.id, 'unknown'),
      at(null, 'Forecast update', 'system'),
    ]);
    await owner.delete(`/api/trips/${tripId}/members/${editor.id}`);
    await viewer.post(`/api/trips/${tripId}/leave`);

    const { messages } = (await owner.get(`/api/trips/${tripId}/messages`)).body;
    const senders = Object.fromEntries(messages.map((m) => [m.text, m.sender]));
    assert.deepEqual(senders.owner, { id: owner.id, name: owner.name, status: 'member' });
    assert.deepEqual(senders.editor, { id: editor.id, name: editor.name, status: 'removed' });
    assert.deepEqual(senders.viewer, { id: viewer.id, name: viewer.name, status: 'left' });
    assert.deepEqual(senders.gone, { id: gone.id, name: null, status: 'left' });
    assert.deepEqual(senders.nameless, { id: nameless.id, name: null, status: 'member' });
    assert.deepEqual(senders.deleted, { id: null, name: null, status: 'deleted' });
    assert.deepEqual(senders.unknown, { id: unknown.id, name: null, status: 'unknown' });
    assert.equal(senders['Forecast update'], null);
  });

  it('shows a current member’s new display name on old messages', async () => {
    const { owner, trip, tripId } = await sharedTrip();
    await addMessages(trip._id, 1, { sender: owner.id, kind: 'user' });
    await owner.patch('/api/account', { displayName: 'Renamed' });
    const { messages } = (await owner.get(`/api/trips/${tripId}/messages`)).body;
    assert.equal(messages[0].sender.name, 'Renamed');
  });
});

describe('unread counters and chat:read', () => {
  it('counts others’ and system messages, never own ones, and chat:read resets them', async () => {
    const { owner, viewer, trip, tripId } = await sharedTrip();
    const ownerSocket = await joined(owner, tripId);
    await say(ownerSocket, tripId, 'from owner');
    await addMessages(trip._id, 2);
    const viewerSocket = await joined(viewer, tripId);
    const own = await say(viewerSocket, tripId, 'from viewer');

    assert.equal(await unreadOf(viewer, tripId), 3);
    assert.equal(await unreadOf(owner, tripId), 3);
    const detail = (await viewer.get(`/api/trips/${tripId}`)).body.chat;
    assert.deepEqual(detail, { lastReadId: detail.lastReadId, unread: 3 });

    assert.deepEqual(
      await emit(viewerSocket, 'chat:read', { tripId, messageId: own.message._id }),
      {
        ok: true,
      },
    );
    assert.equal(await unreadOf(viewer, tripId), 0);
    assert.equal((await viewer.get(`/api/trips/${tripId}`)).body.chat.lastReadId, own.message._id);
  });

  it('never moves the read mark back', async () => {
    const { viewer, trip, tripId } = await sharedTrip();
    const [first, second] = await addMessages(trip._id, 2);
    const socket = await joined(viewer, tripId);
    await emit(socket, 'chat:read', { tripId, messageId: String(second._id) });
    await emit(socket, 'chat:read', { tripId, messageId: String(first._id) });
    assert.equal(await unreadOf(viewer, tripId), 0);
  });

  it('refuses a message from another trip', async () => {
    const { viewer, tripId } = await sharedTrip();
    const other = await sharedTrip();
    const [foreign] = await addMessages(other.trip._id, 1);
    const socket = await joined(viewer, tripId);
    const ack = await emit(socket, 'chat:read', { tripId, messageId: String(foreign._id) });
    assert.equal(codeOf(ack), 'VALIDATION_ERROR');
  });

  it(`stops counting at ${LIMITS.chatUnreadMax + 1} ("99+")`, async () => {
    const { viewer, trip, tripId } = await sharedTrip();
    await addMessages(trip._id, LIMITS.chatUnreadMax + 20);
    assert.equal(await unreadOf(viewer, tripId), LIMITS.chatUnreadMax + 1);
  });

  it('shows no counter on a trip that is not shared', async () => {
    const owner = await plusUser();
    const trip = await dbTrip(owner);
    await addMessages(trip._id, 3);
    assert.equal(await unreadOf(owner, trip._id), 0);
  });

  it('starts a new member at 0 although they see the earlier history', async () => {
    const owner = await plusUser();
    const friend = await newUser();
    const trip = await dbTrip(owner, [[await newUser(), 'editor']]);
    await addMessages(trip._id, 3);
    // createFromTime has second precision: the invite must be in a later second.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    mock.method(globalThis, 'fetch', async () => brevoAccepted());
    const res = await owner.post(`/api/trips/${trip._id}/members`, {
      email: friend.email,
      role: 'viewer',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(await unreadOf(friend, trip._id), 0);
    const history = (await friend.get(`/api/trips/${trip._id}/messages`)).body.messages;
    assert.equal(history.length, 3);
  });
});
