import User from '../models/User.js';
import { LIMITS } from '../config/plans.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { planKeyOf } from '../utils/plan.js';
import { dayKey } from '../utils/days.js';
import { addDaysISO, dateOnly, FORECAST_DAYS } from '../utils/aiForecast.js';
import {
  alertText,
  alertWindow,
  checkAlertDaily,
  compareDay,
  locationKey,
} from '../utils/alertRules.js';
import { alertSummary } from './alertView.js';
import * as tripService from './tripService.js';
import * as pushService from './pushService.js';
import * as chatService from './chatService.js';
import * as emailService from './emailService.js';
import { consumePersonal, refundPersonal } from './quotaService.js';
import { messageViews } from './chatView.js';
import * as realtime from '../socket/realtime.js';

const utcDate = (iso) => new Date(`${iso}T00:00:00Z`);

// A day either side covers every time zone.
const candidateRange = (now) => {
  const today = dayKey('UTC', now);
  return {
    from: utcDate(addDaysISO(today, -1)),
    to: utcDate(addDaysISO(today, FORECAST_DAYS)),
  };
};

export const toggle = async ({ ctx, enabled }) => {
  const now = new Date();
  if (enabled && alertWindow(ctx.trip, now) === 'ended') {
    throw new ApiError(409, 'Trip has ended', 'TRIP_ENDED');
  }
  const trip = await tripService.setAlerts({ ctx, enabled });
  if (!enabled && !(await tripService.hasLiveAlerts(ctx.actor._id, candidateRange(now).from))) {
    await pushService.removeAll(ctx.actor._id);
  }
  return alertSummary({ ...ctx, trip }, now);
};

const plusOwners = async (trips) => {
  const ids = [...new Set(trips.map((t) => String(t.owner)))];
  const users = await User.find({ _id: { $in: ids }, deletingAt: null })
    .select('email emailVerifiedAt accountType stripe')
    .lean();
  return new Map(users.filter((u) => planKeyOf(u) === 'plus').map((u) => [String(u._id), u]));
};

const loadCandidates = async (now) => {
  const trips = await tripService.alertCandidates(candidateRange(now));
  const owners = await plusOwners(trips);
  return { trips: trips.filter((t) => owners.has(String(t.owner))), owners };
};

// Soonest first, so the cut leaves out the trips furthest away.
export const locations = async (now = new Date()) => {
  const { trips } = await loadCandidates(now);
  const byKey = new Map();
  for (const trip of trips) {
    const key = locationKey(trip.destination);
    const start = dateOnly(trip.startDate);
    const known = byKey.get(key);
    if (!known) byKey.set(key, { key, start, destination: trip.destination });
    else if (start < known.start) known.start = start;
  }
  return [...byKey.values()]
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, LIMITS.alerts.maxLocations)
    .map(({ key, destination }) => ({
      key,
      latitude: Number(destination.latitude.toFixed(2)),
      longitude: Number(destination.longitude.toFixed(2)),
      timezone: key.slice(key.lastIndexOf(',') + 1),
    }));
};

const evaluate = (trip, daily, owner) => {
  const planRef = owner.stripe?.subscriptionId ?? null;
  const kept = (trip.alerts.planRef ?? null) === planRef ? (trip.alerts.days ?? []) : [];
  const before = new Map(kept.map((d) => [d.date, d]));
  const start = dateOnly(trip.startDate);
  const end = dateOnly(trip.endDate);
  const shared = trip.members.length > 1;
  const seen = new Set();
  const days = [];
  const ownerChanges = [];
  const chatChanges = [];

  for (const day of daily) {
    if (day.date < start || day.date > end) continue;
    seen.add(day.date);
    const previous = before.get(day.date);
    const owner = compareDay(previous?.owner, day);
    const chat = shared ? compareDay(previous?.chat, day) : null;
    ownerChanges.push(...owner.changes);
    if (chat) chatChanges.push(...chat.changes);
    days.push({
      date: day.date,
      owner: owner.reference,
      ownerBefore: previous?.owner ?? null,
      chat: chat?.reference ?? null,
    });
  }
  // Later trip days the forecast didn't cover keep what they had.
  const firstForecast = daily[0]?.date ?? '';
  for (const old of kept) {
    const inTrip = old.date >= start && old.date <= end;
    if (!seen.has(old.date) && old.date >= firstForecast && inTrip) {
      days.push({ date: old.date, owner: old.owner, ownerBefore: old.owner, chat: old.chat });
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  return {
    trip,
    owner,
    planRef,
    days,
    ownerChanges,
    ownerText: alertText(ownerChanges),
    chatText: alertText(chatChanges),
  };
};

// A retried alert must be found again next time: its parts go back to what the owner heard.
const keepOwnerReferences = (result) => {
  for (const change of result.ownerChanges) {
    const day = result.days.find((d) => d.date === change.date);
    day.owner = { ...day.owner, [change.part]: day.ownerBefore?.[change.part] ?? null };
  }
};

const tripLink = (tripId) => `${env.CLIENT_ORIGINS[0]}/trips/${tripId}`;

const sendDigest = async (owner, entries) => {
  const subject = String(owner._id);
  try {
    await consumePersonal({
      metric: 'alertEmail',
      subject,
      limit: LIMITS.alertEmailsPerDay,
      code: 'ALERT_EMAIL_LIMIT',
      plan: 'plus',
    });
  } catch (err) {
    if (err.statusCode === 429) return false;
    throw err;
  }
  const trips = entries.map(({ trip, ownerText }) => ({
    title: trip.title ?? trip.destination.name,
    startDate: trip.startDate,
    endDate: trip.endDate,
    text: ownerText,
    link: tripLink(trip._id),
  }));
  const { sent } = await emailService.send({
    priority: 3,
    template: 'forecastAlert',
    to: owner.email,
    data: { trips },
  });
  if (!sent) await refundPersonal({ metric: 'alertEmail', subject });
  return sent;
};

const notifyOwner = async (owner, results, counts) => {
  const digest = [];
  for (const result of results) {
    const { trip, ownerText } = result;
    const push = await pushService.send(owner._id, {
      userId: String(owner._id),
      tripId: String(trip._id),
      title: trip.title ?? trip.destination.name,
      body: ownerText,
    });
    if (push.delivered) counts.pushes += 1;
    else if (push.failed) keepOwnerReferences(result);
    else digest.push(result);
  }
  if (digest.length && (await sendDigest(owner, digest))) counts.emails += 1;
};

const postToChat = async ({ trip, chatText }) => {
  const message = await chatService.postSystem({ tripId: trip._id, text: chatText });
  const [view] = await messageViews([message], trip);
  realtime.chatMessage(trip._id, view);
};

export const run = async (forecasts, now = new Date()) => {
  const daily = new Map();
  for (const { key, daily: days } of forecasts) {
    if (!checkAlertDaily(days, now)) daily.set(key, days);
  }

  const { trips, owners } = await loadCandidates(now);
  const results = trips
    .filter((trip) => daily.has(locationKey(trip.destination)))
    .map((trip) =>
      evaluate(trip, daily.get(locationKey(trip.destination)), owners.get(String(trip.owner))),
    );

  const counts = { trips: results.length, alerts: 0, pushes: 0, emails: 0, chatMessages: 0 };
  const changedByOwner = new Map();
  for (const result of results) {
    if (!result.ownerText) continue;
    counts.alerts += 1;
    const key = String(result.trip.owner);
    changedByOwner.set(key, [...(changedByOwner.get(key) ?? []), result]);
  }
  for (const [ownerId, changed] of changedByOwner) {
    await notifyOwner(owners.get(ownerId), changed, counts);
  }
  for (const result of results.filter((r) => r.chatText)) {
    await postToChat(result);
    counts.chatMessages += 1;
  }

  for (const result of results) {
    await tripService.saveAlertState(result.trip, {
      days: result.days.map(({ date, owner, chat }) => ({ date, owner, chat })),
      planRef: result.planRef,
      checkedAt: now,
    });
  }

  const keep = await tripService.ownersWithLiveAlerts(candidateRange(now).from);
  await pushService.removeUnused(keep);

  console.log('[jobs]', JSON.stringify({ job: 'alerts', locations: daily.size, ...counts }));
  return counts;
};
