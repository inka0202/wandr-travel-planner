import Message from '../models/Message.js';
import { LIMITS } from '../config/plans.js';

const DUPLICATE_KEY = 11000;

// Idempotent by clientId: a Retry of a stored message returns it with created: false.
export const send = async ({ tripId, userId, text, clientId }) => {
  try {
    const message = await Message.create({
      trip: tripId,
      sender: userId,
      kind: 'user',
      text,
      clientId,
    });
    return { message: message.toObject(), created: true };
  } catch (err) {
    if (err?.code !== DUPLICATE_KEY) throw err;
    const message = await Message.findOne({ trip: tripId, sender: userId, clientId }).lean();
    if (!message) throw err;
    return { message, created: false };
  }
};

export const postSystem = async ({ tripId, text }) =>
  (await Message.create({ trip: tripId, sender: null, kind: 'system', text })).toObject();

const page = async (filter, sort, limit) => {
  const found = await Message.find(filter)
    .sort({ _id: sort })
    .limit(limit + 1)
    .lean();
  const hasMore = found.length > limit;
  const messages = found.slice(0, limit);
  return { messages: sort === -1 ? messages.reverse() : messages, hasMore };
};

// Oldest first: `after` catches up, `before` pages back, neither gives the newest page.
export const history = ({ tripId, before, after }) => {
  if (after) return page({ trip: tripId, _id: { $gt: after } }, 1, LIMITS.chatCatchUpMax);
  const older = before ? { _id: { $lt: before } } : {};
  return page({ trip: tripId, ...older }, -1, LIMITS.chatPageSize);
};

const memberOf = (trip, userId) => trip.members.find((m) => String(m.user) === String(userId));

const isShared = (trip) => trip.members.length > 1;

// Others' and system messages after the last read one; stops at chatUnreadMax + 1 ("99+").
const unreadFor = (trip, userId) => {
  const me = memberOf(trip, userId);
  if (!me || !isShared(trip)) return 0;
  const filter = { trip: trip._id, sender: { $ne: userId } };
  if (me.lastReadId) filter._id = { $gt: me.lastReadId };
  return Message.countDocuments(filter, { limit: LIMITS.chatUnreadMax + 1 });
};

export const unreadCounts = async (trips, userId) => {
  const counts = await Promise.all(trips.map((trip) => unreadFor(trip, userId)));
  return new Map(trips.map((trip, i) => [String(trip._id), counts[i]]));
};

export const chatSummary = async (trip, userId) => ({
  lastReadId: memberOf(trip, userId)?.lastReadId ?? null,
  unread: await unreadFor(trip, userId),
});

export const belongsTo = (tripId, messageId) => Message.exists({ _id: messageId, trip: tripId });

export const deleteForTrip = (tripId) => Message.deleteMany({ trip: tripId });

export const anonymize = (userId) =>
  Message.updateMany({ sender: userId }, { $set: { sender: null } });
