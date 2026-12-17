// No `@/` imports and no JSX: `node --test` loads this file directly.

export const SESSION_KEY = 'session';
const tripKey = (userId, tripId) => `trip:${userId}:${tripId}`;
const tripPrefix = (userId) => `trip:${userId}:`;
const listKey = (userId, name) => `list:${userId}:${name}`;

export const sessionFromMe = ({ user, plan }, now = Date.now()) => ({
  userId: user._id,
  user: {
    _id: user._id,
    displayName: user.displayName ?? null,
    emailVerified: Boolean(user.emailVerified),
    accountType: user.accountType,
  },
  plan: { key: plan.key, limits: plan.limits, fixed: plan.fixed },
  savedAt: now,
});

// Not verified here: the server verifies every request.
export const userIdFromToken = (token) => {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).sub ?? null;
  } catch {
    return null;
  }
};

export const sessionFor = (session, token) =>
  session && token && session.userId === userIdFromToken(token) ? session : null;

// Emails, the share link, chat and AI never go on the device.
export const tripCopy = ({ trip, access }) => {
  const rest = { ...trip };
  delete rest.link;
  delete rest.shareLink;
  const members = (trip.members ?? []).map((m) => {
    const member = { ...m };
    delete member.email;
    return member;
  });
  return { trip: { ...rest, members }, access };
};

export const keepTrip = async (store, userId, view, { max, now = Date.now() }) => {
  await store.put(tripKey(userId, view.trip._id), {
    ...tripCopy(view),
    savedAt: now,
    openedAt: now,
  });
  const keys = await store.keys(tripPrefix(userId));
  if (keys.length <= max) return;
  const entries = await Promise.all(keys.map(async (key) => [key, await store.get(key)]));
  entries.sort((a, b) => (b[1]?.openedAt ?? 0) - (a[1]?.openedAt ?? 0));
  await Promise.all(entries.slice(max).map(([key]) => store.del(key)));
};

export const readTrip = async (store, userId, tripId, now = Date.now()) => {
  const copy = await store.get(tripKey(userId, tripId));
  if (!copy) return null;
  await store.put(tripKey(userId, tripId), { ...copy, openedAt: now });
  return copy;
};

export const dropTrip = (store, userId, tripId) => store.del(tripKey(userId, tripId));

export const savedTripIds = async (store, userId) =>
  new Set(
    (await store.keys(tripPrefix(userId))).map((key) => key.slice(tripPrefix(userId).length)),
  );

export const keepList = (store, userId, name, items, now = Date.now()) =>
  store.put(listKey(userId, name), { items, savedAt: now });

export const readList = (store, userId, name) => store.get(listKey(userId, name));

export const memoryStore = () => {
  const map = new Map();
  return {
    get: async (key) => map.get(key) ?? null,
    put: async (key, value) => void map.set(key, structuredClone(value)),
    del: async (key) => void map.delete(key),
    keys: async (prefix) => [...map.keys()].filter((key) => key.startsWith(prefix)),
    clear: async () => map.clear(),
  };
};
