import { getTrip, listTrips } from './trips';
import { listFolders } from './folders';
import { deviceStore } from '@/lib/offlineDb';
import { dropTrip, keepList, keepTrip, readList, readTrip, savedTripIds } from '@/lib/offlineStore';

// Only a missing answer (offline, timeout) falls back to the copy.
const noResponse = (err) => Boolean(err?.isAxiosError && !err.response);
const statusOf = (err) => err?.response?.status;

export class NotSavedOffline extends Error {
  constructor() {
    super('NOT_SAVED_OFFLINE');
    this.notSavedOffline = true;
  }
}

export const loadTrip = async (id, { userId, max }) => {
  try {
    const view = await getTrip(id);
    if (userId && max) await keepTrip(deviceStore, userId, view, { max });
    return { ...view, offline: false };
  } catch (err) {
    if (statusOf(err) === 404 && userId) await dropTrip(deviceStore, userId, id);
    if (!noResponse(err) || !userId) throw err;
    const copy = await readTrip(deviceStore, userId, id);
    if (!copy) throw new NotSavedOffline();
    return { trip: copy.trip, access: copy.access, offline: true, savedAt: copy.savedAt };
  }
};

const loadList = async (name, fetchList, userId) => {
  try {
    const items = await fetchList();
    if (userId) await keepList(deviceStore, userId, name, items);
    return { items, savedAt: null };
  } catch (err) {
    if (!noResponse(err) || !userId) throw err;
    const saved = await readList(deviceStore, userId, name);
    if (!saved) throw err;
    return { items: saved.items, savedAt: saved.savedAt };
  }
};

export const loadTrips = async (userId) => {
  const { items, savedAt } = await loadList('trips', listTrips, userId);
  const savedIds = savedAt ? await savedTripIds(deviceStore, userId) : null;
  return { trips: items, savedAt, savedIds };
};

export const loadFolders = async (userId) => (await loadList('folders', listFolders, userId)).items;
