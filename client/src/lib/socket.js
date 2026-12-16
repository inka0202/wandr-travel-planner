import { io } from 'socket.io-client';
import { TOKEN_KEY } from './constants.js';

// Same origin in development (Vite proxies /socket.io); the Render origin in production.
const apiBase = import.meta.env.VITE_API_BASE_URL;
const url = apiBase ? apiBase.replace(/\/api\/?$/, '') : undefined;

let socket = null;
let users = 0;

// Open only while a trip page uses it.
export const acquireSocket = () => {
  socket ??= io(url, {
    path: '/socket.io',
    autoConnect: false,
    auth: (cb) => cb({ token: localStorage.getItem(TOKEN_KEY) }),
  });
  users += 1;
  if (users === 1) socket.connect();
  return socket;
};

export const releaseSocket = () => {
  users = Math.max(0, users - 1);
  if (users === 0) socket?.disconnect();
};

export const closeSocket = () => socket?.disconnect();
