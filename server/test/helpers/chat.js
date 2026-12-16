import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Trip from '../../src/models/Trip.js';
import User from '../../src/models/User.js';
import Message from '../../src/models/Message.js';
import { registerUser } from './users.js';

const DAY = 24 * 60 * 60 * 1000;
const PLUS = { 'stripe.status': 'active' };

export const emit = (socket, event, payload) => socket.timeout(5000).emitWithAck(event, payload);

export const nextEvent = (socket, event) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event}`)), 5000);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

export const quietFor = (socket, event, ms = 300) =>
  new Promise((resolve, reject) => {
    const fail = () => reject(new Error(`unexpected ${event}`));
    socket.once(event, fail);
    setTimeout(() => {
      socket.off(event, fail);
      resolve();
    }, ms);
  });

export const say = (socket, tripId, text, clientId = crypto.randomUUID()) =>
  emit(socket, 'chat:send', { tripId, text, clientId });

export const codeOf = (ack) => ack.error?.code;

export const addMessages = (tripId, count, fields = {}) =>
  Message.insertMany(
    Array.from({ length: count }, (_, i) => ({
      trip: tripId,
      sender: null,
      kind: 'system',
      text: `m${i + 1}`,
      ...fields,
    })),
  );

export const chatHelpers = (ctx, nextIp, prefix) => {
  const clients = [];
  let userNo = 0;

  const newUser = async (fields = {}) => {
    const n = ++userNo;
    const ip = nextIp();
    const res = await registerUser(ctx.api(ip), {
      email: `${prefix}${n}@example.com`,
      displayName: `User ${n}`,
    });
    assert.equal(res.status, 201);
    const id = res.body.user._id;
    if (Object.keys(fields).length) await User.updateOne({ _id: id }, { $set: fields });
    const auth = `Bearer ${res.body.token}`;
    const api = () => ctx.api(ip);
    return {
      id,
      ip,
      email: res.body.user.email,
      token: res.body.token,
      name: 'displayName' in fields ? fields.displayName : `User ${n}`,
      get: (url) => api().get(url).set('Authorization', auth),
      post: (url, body) => api().post(url).set('Authorization', auth).send(body),
      patch: (url, body) => api().patch(url).set('Authorization', auth).send(body),
      delete: (url, body) => api().delete(url).set('Authorization', auth).send(body),
    };
  };
  const plusUser = () => newUser(PLUS);

  const dbTrip = async (owner, members = []) => {
    const startDate = new Date(Date.now() + 5 * DAY);
    const trip = await Trip.create({
      user: owner.id,
      owner: owner.id,
      origin: 'manual',
      title: 'Gdansk',
      destination: { name: 'Gdansk', latitude: 54.35, longitude: 18.65 },
      startDate,
      endDate: new Date(startDate.getTime() + 2 * DAY),
      members: [
        { user: owner.id, role: 'owner', addedAt: new Date(), seenAt: new Date() },
        ...members.map(([m, role]) => ({ user: m.id, role, addedAt: new Date() })),
      ],
    });
    await User.updateOne({ _id: owner.id }, { $inc: { 'ownedTrips.manual': 1 } });
    return trip;
  };

  // Owner on Plus with an editor and a viewer (both Free).
  const sharedTrip = async () => {
    const owner = await plusUser();
    const editor = await newUser();
    const viewer = await newUser();
    const trip = await dbTrip(owner, [
      [editor, 'editor'],
      [viewer, 'viewer'],
    ]);
    return { owner, editor, viewer, trip, tripId: String(trip._id) };
  };

  const connect = async (user) => {
    const socket = await ctx.connect({ token: user.token, ip: user.ip });
    clients.push(socket);
    return socket;
  };

  const joined = async (user, tripId) => {
    const socket = await connect(user);
    const ack = await emit(socket, 'chat:join', { tripId });
    assert.equal(ack.ok, true, JSON.stringify(ack));
    return socket;
  };

  const unreadOf = async (user, tripId) =>
    (await user.get('/api/trips')).body.trips.find((t) => t._id === String(tripId)).unread;

  const closeAll = () => {
    for (const socket of clients.splice(0)) socket.close();
  };

  return { newUser, plusUser, dbTrip, sharedTrip, connect, joined, unreadOf, closeAll };
};
