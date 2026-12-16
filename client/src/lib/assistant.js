import { MESSAGES as M, errorMessage } from './messages.js';
import { addDaysISO, toDateOnly, todayISO } from './dates.js';
import { daySeparator, sameDay, senderLabel, timeLabel } from './chat.js';

const STARTER_DAYS_MAX = 7;
const FORECAST_FIELDS = ['tempMax', 'tempMin', 'weatherCode', 'precipitationProb', 'windMax'];

export const tripDays = (trip) =>
  Math.round(
    (Date.parse(toDateOnly(trip.endDate)) - Date.parse(toDateOnly(trip.startDate))) / 864e5,
  ) + 1;

export const starterPrompts = (trip) => [
  M.AI_STARTER_DAYS(Math.min(tripDays(trip), STARTER_DAYS_MAX)),
  M.AI_STARTER_RAIN,
  M.AI_STARTER_BEST,
];

// Only the trip's days, and only a forecast for the trip's own time zone (the server refuses others).
export const forecastPayload = (trip, weather, now = new Date()) => {
  if (!weather?.daily?.length) return null;
  const zone = trip.destination.timezone;
  if (zone && weather.timezone !== zone) return null;
  const start = toDateOnly(trip.startDate);
  const end = toDateOnly(trip.endDate);
  const first = addDaysISO(todayISO(now), -1);
  const last = addDaysISO(todayISO(now), 7);
  const daily = weather.daily
    .filter((d) => d.date >= start && d.date <= end && d.date >= first && d.date <= last)
    .slice(0, 7)
    .map((d) => ({
      date: d.date,
      ...Object.fromEntries(FORECAST_FIELDS.map((f) => [f, Math.round(d[f] ?? 0)])),
    }));
  return daily.length ? { timezone: weather.timezone, daily } : null;
};

const reasonText = (code, details) =>
  errorMessage({ response: { data: { error: { code, details } } } });

// The input, or the one reason that replaces it, from the server's panel state.
export const footerState = ({ state, role, online }) => {
  if (!state) return { open: false, text: '', upgrade: false };
  const code = state.deniedCode;
  if (!code) return online ? { open: true } : { open: false, text: M.OFFLINE, upgrade: false };
  const details = { plan: state.plan, resetsAt: state.resetsAt };
  const upgrade =
    code === 'AI_FREE_SCOPE' ||
    code === 'TRIP_OVER_FREE_LIMIT' ||
    (code === 'AI_DAILY_LIMIT' && state.plan === 'free') ||
    // Upgrading lets a Free editor send; a viewer couldn't anyway.
    (code === 'AI_EDITORS_WITH_PLUS_ONLY' && role === 'editor');
  return { open: false, text: reasonText(code, details), upgrade };
};

export const notAdded = (suggestions, addedXids) =>
  suggestions.filter((s) => !addedXids.has(s.xid));

export const wouldExceed = (count, adding, max) => count + adding > max;

// Questions carry a label only in shared trips.
export const buildAssistantRows = (messages, { shared, now = new Date() }) => {
  const rows = [];
  let prev = null;
  for (const message of messages) {
    if (!prev || !sameDay(prev.createdAt, message.createdAt)) {
      rows.push({
        type: 'day',
        key: `day-${message._id ?? message.clientId}`,
        label: daySeparator(message.createdAt, now),
      });
    }
    const question = message.role === 'user';
    rows.push({
      type: 'message',
      key: message._id ?? message.clientId,
      message,
      question,
      label: question ? (shared ? M.AI_ASKED(senderLabel(message.author)) : null) : M.AI_LABEL,
      time: timeLabel(message.createdAt),
    });
    prev = message;
  }
  return rows;
};
