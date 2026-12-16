// Every function does nothing until attachSocket() has run,
// so scripts and REST-only tests never need a Socket.IO server.

let io = null;

export const setServer = (server) => {
  io = server;
};

export const tripRoom = (tripId) => `trip:${tripId}`;
export const userRoom = (userId) => `user:${userId}`;

export const chatMessage = (tripId, message) => {
  io?.to(tripRoom(tripId)).emit('chat:message', { tripId: String(tripId), message });
};

export const aiMessage = (tripId, messages) => {
  io?.to(tripRoom(tripId)).emit('ai:message', { tripId: String(tripId), messages });
};

export const tripUpdated = (tripId, version) => {
  io?.to(tripRoom(tripId)).emit('trip:updated', { tripId: String(tripId), version });
};

export const tripDeleted = (tripId) => {
  if (!io) return;
  io.to(tripRoom(tripId)).emit('trip:deleted', { tripId: String(tripId) });
  io.in(tripRoom(tripId)).socketsLeave(tripRoom(tripId));
};

export const memberRemoved = (tripId, userId) => {
  if (!io) return;
  io.in(userRoom(userId)).socketsLeave(tripRoom(tripId));
  io.to(userRoom(userId)).emit('chat:removed', { tripId: String(tripId) });
};

export const chatState = (tripId, readOnly) => {
  io?.to(tripRoom(tripId)).emit('chat:state', { tripId: String(tripId), readOnly });
};

export const disconnectUser = (userId) => {
  io?.in(userRoom(userId)).disconnectSockets(true);
};
