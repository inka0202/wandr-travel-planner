import { BURST, LIMITS } from '../config/plans.js';
import { ApiError } from '../utils/ApiError.js';
import { authenticate } from '../utils/authenticate.js';
import { loadTripAccess } from '../access/tripAccess.js';
import { assertCan, can } from '../access/can.js';
import * as chatService from '../services/chatService.js';
import { markRead } from '../services/tripService.js';
import { messageViews } from '../services/chatView.js';
import { createBurst } from './burst.js';
import * as realtime from './realtime.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const isId = (v) => typeof v === 'string' && OBJECT_ID.test(v);

const invalid = () => new ApiError(400, 'Invalid payload', 'VALIDATION_ERROR');

const tripIdOf = (payload) => {
  if (!isId(payload.tripId)) throw invalid();
  return payload.tripId;
};

const sendBurst = createBurst(BURST.chatSend);

// Reloaded on every event, so expiry, a password change or deletion applies at once.
const userOf = (socket) => authenticate(socket.data.token);

const access = async (socket, tripId, action) => {
  const user = await userOf(socket);
  const ctx = await loadTripAccess({ tripId, user });
  await assertCan(ctx, action);
  return { user, ctx };
};

const join = async (socket, payload) => {
  const tripId = tripIdOf(payload);
  const { ctx } = await access(socket, tripId, 'readChat');
  const send = await can(ctx, 'sendChat');
  socket.join(realtime.tripRoom(tripId));
  return { ok: true, readOnly: !send.ok && send.code === 'CHAT_READ_ONLY' };
};

const leave = async (socket, payload) => {
  socket.leave(realtime.tripRoom(tripIdOf(payload)));
  return { ok: true };
};

const send = async (socket, payload) => {
  const tripId = tripIdOf(payload);
  const { text, clientId } = payload;
  if (typeof text !== 'string' || typeof clientId !== 'string' || !UUID.test(clientId)) {
    throw invalid();
  }

  const user = await userOf(socket);
  if (!user.displayName?.trim()) throw new ApiError(400, 'Display name required', 'NAME_REQUIRED');
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > LIMITS.chatMessageMaxChars) {
    throw new ApiError(400, 'Message length out of range', 'VALIDATION_ERROR');
  }
  if (!sendBurst(String(user._id))) {
    throw new ApiError(429, 'Too many chat messages', 'CHAT_RATE_LIMITED');
  }

  const ctx = await loadTripAccess({ tripId, user });
  await assertCan(ctx, 'sendChat');
  const { message, created } = await chatService.send({
    tripId,
    userId: user._id,
    text: trimmed,
    clientId,
  });
  const [view] = await messageViews([message], ctx.trip);
  if (created) realtime.chatMessage(tripId, view);
  return { message: view };
};

const read = async (socket, payload) => {
  const tripId = tripIdOf(payload);
  if (!isId(payload.messageId)) throw invalid();
  const { user } = await access(socket, tripId, 'readChat');
  if (!(await chatService.belongsTo(tripId, payload.messageId))) throw invalid();
  await markRead({ tripId, userId: user._id, messageId: payload.messageId });
  return { ok: true };
};

const HANDLERS = { 'chat:join': join, 'chat:leave': leave, 'chat:send': send, 'chat:read': read };

const errorReply = (err, event) => {
  if (err instanceof ApiError) return { error: { message: err.message, code: err.code } };
  // Never the text, ids or tokens.
  console.error(`[socket] event=${event}`);
  return { error: { message: 'Internal Server Error', code: 'INTERNAL' } };
};

export const registerChatHandlers = (socket) => {
  for (const [event, handler] of Object.entries(HANDLERS)) {
    socket.on(event, async (...args) => {
      const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
      const payload = args[0] !== null && typeof args[0] === 'object' ? args[0] : {};
      try {
        ack(await handler(socket, payload));
      } catch (err) {
        ack(errorReply(err, event));
      }
    });
  }
};
