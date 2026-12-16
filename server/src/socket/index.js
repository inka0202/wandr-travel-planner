import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { BURST, LIMITS } from '../config/plans.js';
import { ApiError } from '../utils/ApiError.js';
import { authenticate } from '../utils/authenticate.js';
import { MongoRateLimitStore } from '../middleware/rateLimitStore.js';
import { registerChatHandlers } from './chatHandlers.js';
import { setServer, userRoom } from './realtime.js';

// Like Express with `trust proxy` 1: the address Render's proxy added, else the socket's own.
export const clientIp = (request) => {
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    const last = forwarded.split(',').at(-1).trim();
    if (last) return last;
  }
  return request.socket?.remoteAddress ?? 'unknown';
};

const connectStore = new MongoRateLimitStore('socketConnect');
connectStore.init({ windowMs: BURST.socketConnect.windowMs });

// A failed limiter store refuses; it never lets a connection through.
const handshake = async (socket, next) => {
  let hits;
  try {
    ({ totalHits: hits } = await connectStore.increment(clientIp(socket.request)));
  } catch {
    console.error('[socket] event=handshake');
    return next(new Error('INTERNAL'));
  }
  if (hits > BURST.socketConnect.limit) return next(new Error('RATE_LIMITED'));

  const token = socket.handshake.auth?.token;
  try {
    const user = await authenticate(token);
    socket.data.userId = String(user._id);
    socket.data.token = token;
    return next();
  } catch (err) {
    if (err instanceof ApiError && err.statusCode === 401) return next(new Error('UNAUTHORIZED'));
    console.error('[socket] event=handshake');
    return next(new Error('INTERNAL'));
  }
};

// Too many open connections: the oldest is told why and closed, so it doesn't reconnect.
const capConnections = async (io, userId) => {
  const sockets = await io.in(userRoom(userId)).fetchSockets();
  const extra = sockets.length - LIMITS.socketsPerUser;
  if (extra <= 0) return;
  sockets
    .sort((a, b) => a.handshake.issued - b.handshake.issued)
    .slice(0, extra)
    .forEach((s) => {
      s.emit('session:replaced');
      s.disconnect(true);
    });
};

export const attachSocket = (httpServer) => {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: env.CLIENT_ORIGINS },
    maxHttpBufferSize: LIMITS.socketFrameMaxBytes,
  });
  io.use(handshake);
  io.on('connection', async (socket) => {
    registerChatHandlers(socket);
    socket.join(userRoom(socket.data.userId));
    try {
      await capConnections(io, socket.data.userId);
    } catch {
      console.error('[socket] event=connection');
    }
  });
  setServer(io);
  return io;
};
