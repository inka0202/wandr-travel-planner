import CacheEntry from '../models/CacheEntry.js';

const MISS = Object.freeze({ hit: false });

// MongoDB removes expired entries only about once a minute, so reads check expiresAt.
export const get = async (key) => {
  const entry = await CacheEntry.findOne({ _id: key, expiresAt: { $gt: new Date() } }).lean();
  if (!entry) return MISS;
  return { hit: true, value: entry.value, notFound: entry.notFound };
};

const put = (key, fields, ttlMs) =>
  CacheEntry.updateOne(
    { _id: key },
    { $set: { ...fields, expiresAt: new Date(Date.now() + ttlMs) } },
    { upsert: true },
  );

// Stored as the client receives it: MongoDB would turn undefined fields into null.
export const set = (key, value, ttlMs) =>
  put(key, { value: JSON.parse(JSON.stringify(value)), notFound: false }, ttlMs);

export const setNotFound = (key, ttlMs) => put(key, { value: null, notFound: true }, ttlMs);
