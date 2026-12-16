import { ApiError } from '../utils/ApiError.js';
import { LIMITS, PLANS } from '../config/plans.js';
import * as quota from './quotaService.js';
import * as gemini from './geminiProvider.js';
import * as aiService from './aiService.js';
import { nearby } from './attractionsLookup.js';
import { summaries } from './ratingService.js';
import { forecastStateOf, historyContents, systemInstruction, TOOLS } from './aiPrompt.js';
import { aiMessageViews } from './aiView.js';
import * as realtime from '../socket/realtime.js';

const LOOKUP_ITEMS = 30;

const unavailable = () => new ApiError(503, 'AI provider did not answer', 'AI_UNAVAILABLE');

const lookupOnce = (trip) => {
  let result;
  return () =>
    (result ??= nearby({
      latitude: trip.destination.latitude,
      longitude: trip.destination.longitude,
    }).then(
      (list) => ({ list }),
      () => ({ unavailable: true }),
    ));
};

const TOOL_RUNNERS = {
  searchAttractions: async ({ kind } = {}, state) => {
    const found = await state.lookup();
    if (found.unavailable) return { unavailable: true };
    const wanted = typeof kind === 'string' ? kind.trim().toLowerCase() : '';
    const matches = wanted
      ? found.list.filter((a) => `${a.kind} ${a.name}`.toLowerCase().includes(wanted))
      : found.list;
    return {
      attractions: (matches.length ? matches : found.list).slice(0, LOOKUP_ITEMS).map((a) => ({
        xid: a.xid,
        name: a.name,
        kind: a.kind,
        distanceKm: Math.round(a.distance / 100) / 10,
      })),
      ...(wanted && !matches.length
        ? { note: `Nothing matched "${wanted}"; all places listed.` }
        : {}),
    };
  },
  // The trip's own places too, not only the lookup's.
  getRatings: async ({ xids } = {}, state) => {
    const found = await state.lookup();
    const known = new Set([
      ...(found.unavailable ? [] : found.list.map((a) => a.xid)),
      ...(state.trip.savedAttractions ?? []).map((a) => a.xid),
    ]);
    const wanted = [...new Set(Array.isArray(xids) ? xids : [])]
      .filter((xid) => known.has(xid))
      .slice(0, LOOKUP_ITEMS);
    try {
      const rated = await summaries(wanted);
      return {
        ratings: [...rated].map(([xid, { average, count }]) => ({ xid, average, count })),
      };
    } catch {
      return { unavailable: true };
    }
  },
  // Only places the lookup returned, with the lookup's data, never the model's.
  proposeAttractions: async ({ xids } = {}, state) => {
    const found = await state.lookup();
    if (found.unavailable) return { unavailable: true };
    const byXid = new Map(found.list.map((a) => [a.xid, a]));
    const wanted = [...new Set(Array.isArray(xids) ? xids : [])];
    state.suggestions = wanted
      .filter((xid) => byXid.has(xid))
      .slice(0, LIMITS.aiSuggestionsMax)
      .map((xid) => {
        const { name, latitude, longitude, kind } = byXid.get(xid);
        return { xid, name, latitude, longitude, kind };
      });
    return { shown: state.suggestions.length };
  },
};

const runTool = async (call, state) => {
  const run = TOOL_RUNNERS[call.name];
  const response = run ? await run(call.args, state) : { error: 'Unknown tool' };
  return { functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response } };
};

// Up to aiToolRoundsMax tool rounds, then one text-only request.
const converse = async ({ trip, forecast, contents, state }) => {
  const deadline = Date.now() + LIMITS.aiDeadlineMs;
  const instruction = systemInstruction({ trip, forecast });
  for (let round = 0; ; round++) {
    const last = round === LIMITS.aiToolRoundsMax;
    const timeLeft = deadline - Date.now();
    if (timeLeft <= 0) throw unavailable();
    await quota.spendBudget('gemini');
    const reply = await gemini.generate({
      systemInstruction: instruction,
      contents,
      tools: TOOLS,
      toolMode: last ? 'NONE' : 'AUTO',
      timeoutMs: Math.min(LIMITS.aiRequestTimeoutMs, timeLeft),
    });
    const calls = reply.functionCalls;
    if (!calls.length || last) {
      if (!reply.text) throw unavailable();
      return reply.text;
    }
    contents.push(reply.content);
    const results = await Promise.all(calls.map((call) => runTool(call, state)));
    // Text with only a proposal needs no further request.
    if (reply.text && calls.every((c) => c.name === 'proposeAttractions')) return reply.text;
    contents.push({ role: 'user', parts: results });
  }
};

// Any failure after the allowance was taken refunds it and stores nothing.
export const ask = async ({ ctx, text, clientId, forecast }) => {
  const { trip, actor: user } = ctx;
  if (forecast && trip.destination.timezone && forecast.timezone !== trip.destination.timezone) {
    throw new ApiError(400, 'Forecast is for another time zone', 'VALIDATION_ERROR');
  }

  const stored = await aiService.storedPair(trip._id, user._id, clientId);
  if (stored) return { messages: await aiMessageViews(stored, trip), created: false };

  await quota.consumePersonal({
    ...aiService.counter(user),
    limit: PLANS[ctx.actorPlan].aiMessagesPerDay,
    code: 'AI_DAILY_LIMIT',
    plan: ctx.actorPlan,
  });

  let result;
  try {
    const earlier = await aiService.recent(trip._id);
    const state = { lookup: lookupOnce(trip), trip, suggestions: [] };
    const answer = await converse({
      trip,
      forecast: forecastStateOf(trip, forecast),
      contents: historyContents(earlier, text),
      state,
    });
    result = await aiService.saveExchange({
      trip,
      user,
      text,
      clientId,
      answer,
      suggestions: state.suggestions,
    });
  } catch (err) {
    await quota.refundPersonal(aiService.counter(user));
    if (err instanceof ApiError && err.code?.startsWith('AI_')) {
      console.warn(`[ai] failed reason=${err.code}`);
    }
    throw err;
  }
  if (!result.created) await quota.refundPersonal(aiService.counter(user));

  const messages = await aiMessageViews(result.messages, trip);
  if (result.created) realtime.aiMessage(trip._id, messages);
  return { messages, created: result.created };
};
