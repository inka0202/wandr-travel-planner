import { addDaysISO, toDateOnly, todayISO } from './dates.js';
import { maxStartISO } from './tripDates.js';
import { MESSAGES as M } from './messages.js';

const pickAttraction = ({ xid, name, kind, latitude, longitude, address }) => ({
  xid,
  name,
  kind,
  latitude,
  longitude,
  address,
});

export const editStateFrom = (trip) => ({
  title: trip.title || trip.destination.name,
  startDate: toDateOnly(trip.startDate),
  endDate: toDateOnly(trip.endDate),
  notes: trip.notes ?? '',
  attractions: trip.savedAttractions.map(pickAttraction),
});

// New places at the end, in order; none at all if they would pass the limit.
export const addMany = (state, places, max) => {
  const present = new Set(state.attractions.map((a) => a.xid));
  const fresh = places.filter(
    (p, i) => !present.has(p.xid) && places.findIndex((q) => q.xid === p.xid) === i,
  );
  if (state.attractions.length + fresh.length > max) return { state, added: 0, overLimit: true };
  if (!fresh.length) return { state, added: 0, overLimit: false };
  return {
    state: { ...state, attractions: [...state.attractions, ...fresh.map(pickAttraction)] },
    added: fresh.length,
    overLimit: false,
  };
};

export const tripEditReducer = (state, action) => {
  switch (action.type) {
    case 'set':
      return { ...state, [action.field]: action.value };
    case 'add': {
      const { attraction, max } = action;
      const present = state.attractions.some((a) => a.xid === attraction.xid);
      if (present || state.attractions.length >= max) return state;
      return { ...state, attractions: [...state.attractions, pickAttraction(attraction)] };
    }
    case 'addMany':
      return addMany(state, action.places, action.max).state;
    case 'remove':
      return { ...state, attractions: state.attractions.filter((a) => a.xid !== action.xid) };
    case 'move': {
      const { from, to } = action;
      const last = state.attractions.length - 1;
      if (from === to || from < 0 || to < 0 || from > last || to > last) return state;
      const list = [...state.attractions];
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      return { ...state, attractions: list };
    }
    case 'reset':
      return action.state;
    default:
      return state;
  }
};

const sameOrder = (a, b) => a.length === b.length && a.every((x, i) => x.xid === b[i].xid);

export const isDirty = (state, original) =>
  state.title !== original.title ||
  state.startDate !== original.startDate ||
  state.endDate !== original.endDate ||
  state.notes !== original.notes ||
  !sameOrder(state.attractions, original.attractions);

// The past-start rule applies only to a changed start, so past trips stay saveable.
export const validateEdit = (state, original, limits, now = new Date()) => {
  const errors = {};
  const title = state.title.trim();
  if (!title) errors.title = M.M44;
  else if (title.length > limits.tripTitleMaxChars) errors.title = M.M44a(limits.tripTitleMaxChars);

  if (state.notes.trim().length > limits.tripNotesMaxChars) {
    errors.notes = M.M44b(limits.tripNotesMaxChars);
  }

  const start = toDateOnly(state.startDate);
  const end = toDateOnly(state.endDate);
  if (!start || !end) errors.datesMissing = true;
  else if (end < start) errors.dates = M.M45;
  else if (end > addDaysISO(start, limits.tripMaxDays - 1))
    errors.dates = M.M45a(limits.tripMaxDays);
  else if (start !== original.startDate && start < todayISO(now)) errors.dates = M.M45b;
  else if (start > maxStartISO(now, limits.tripMaxYearsAhead)) {
    errors.dates = M.M45c(limits.tripMaxYearsAhead);
  }

  if (state.attractions.length > limits.attractionsPerTrip) {
    errors.attractions = M.M46(limits.attractionsPerTrip);
  }
  return errors;
};

export const updatePayload = (state, version) => ({
  version,
  title: state.title.trim(),
  startDate: state.startDate,
  endDate: state.endDate,
  notes: state.notes.trim(),
  savedAttractions: state.attractions,
});
