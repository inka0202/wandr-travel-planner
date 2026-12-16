import { MESSAGES as M } from './messages.js';

export const UNSORTED_KEY = 'unsorted';
const COLLAPSED_PREFIX = 'wandr.collapsedFolders.';

const byName = new Intl.Collator(undefined, { sensitivity: 'base' });
// "Summer" and "summer" may both exist: the exact name keeps their order stable.
const exact = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const sortFolders = (folders) =>
  [...folders].sort((a, b) => byName.compare(a.name, b.name) || exact(a.name, b.name));

export const groupTrips = (trips, folders) => {
  const sorted = sortFolders(folders);
  const inFolder = new Map(sorted.map((f) => [f._id, []]));
  const unsorted = [];
  for (const trip of trips) (inFolder.get(trip.folderId) ?? unsorted).push(trip);
  return { sections: sorted.map((f) => ({ folder: f, trips: inFolder.get(f._id) })), unsorted };
};

// The server checks every rule; these two show at once.
export const nameError = (raw, max) => {
  const name = raw.trim();
  if (!name) return M.M73;
  if (name.length > max) return M.M73a(max);
  return null;
};

const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

// Blocked or broken storage: every section stays expanded.
export const readCollapsed = (userId, storage = defaultStorage()) => {
  try {
    const ids = JSON.parse(storage?.getItem(COLLAPSED_PREFIX + userId) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
};

export const writeCollapsed = (userId, collapsed, storage = defaultStorage()) => {
  try {
    storage?.setItem(COLLAPSED_PREFIX + userId, JSON.stringify([...collapsed]));
  } catch {
    // the state just isn't remembered
  }
};
