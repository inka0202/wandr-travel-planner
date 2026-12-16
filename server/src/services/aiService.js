import AiMessage from '../models/AiMessage.js';
import { LIMITS, PLANS } from '../config/plans.js';
import { can } from '../access/can.js';
import * as quota from './quotaService.js';
import { aiMessageViews } from './aiView.js';

const DUPLICATE_KEY = 11000;

export const counter = (user) => ({ metric: 'ai', subject: String(user._id) });

const isDuplicate = (err) =>
  err?.code === DUPLICATE_KEY || err?.writeErrors?.some?.((e) => e.code === DUPLICATE_KEY);

export const messagesToday = (user) => quota.personalUsed(counter(user));

// Denial order: can(), then the sender's allowance, then Wandr's Gemini budget.
export const panelState = async (ctx) => {
  const [allowed, used, budget] = await Promise.all([
    can(ctx, 'sendAI'),
    quota.personalUsed(counter(ctx.actor)),
    quota.budgetStatus('gemini'),
  ]);
  const limit = PLANS[ctx.actorPlan].aiMessagesPerDay;
  const remainingToday = Math.max(limit - used, 0);
  let deniedCode = allowed.ok ? null : allowed.code;
  if (!deniedCode && remainingToday === 0) deniedCode = 'AI_DAILY_LIMIT';
  if (!deniedCode && !budget.available) deniedCode = 'AI_BUDGET_EXHAUSTED';
  return {
    canSend: !deniedCode,
    deniedCode,
    plan: ctx.actorPlan,
    remainingToday,
    limit,
    budgetAvailable: budget.available,
    resetsAt: budget.resetsAt,
  };
};

// Enough to decide on the tab without loading the conversation.
export const tripSummary = async (ctx) => {
  const [allowed, hasConversation, turnOn] = await Promise.all([
    can(ctx, 'sendAI'),
    AiMessage.exists({ trip: ctx.trip._id }),
    can(ctx, 'makeAi'),
  ]);
  const slots = PLANS[ctx.actorPlan].trips.ai;
  const slotFree = slots === null || (ctx.actor.ownedTrips?.ai ?? 0) < slots;
  return {
    canSend: allowed.ok,
    deniedCode: allowed.ok ? null : allowed.code,
    hasConversation: Boolean(hasConversation),
    canTurnOn: turnOn.ok && Boolean(PLANS[ctx.actorPlan].aiScope) && slotFree,
  };
};

const page = async (filter, sort, limit) => {
  const found = await AiMessage.find(filter)
    .sort({ _id: sort })
    .limit(limit + 1)
    .lean();
  const hasMore = found.length > limit;
  const messages = found.slice(0, limit);
  return { messages: sort === -1 ? messages.reverse() : messages, hasMore };
};

// Oldest first: `after` catches up, `before` pages back, neither gives the newest page.
export const history = async ({ trip, before, after }) => {
  const { messages, hasMore } = after
    ? await page({ trip: trip._id, _id: { $gt: after } }, 1, LIMITS.aiCatchUpMax)
    : await page(
        { trip: trip._id, ...(before ? { _id: { $lt: before } } : {}) },
        -1,
        LIMITS.aiPageSize,
      );
  return { messages: await aiMessageViews(messages, trip), hasMore };
};

// A question and its answer are inserted together, so the answer is the next message.
export const storedPair = async (tripId, authorId, clientId) => {
  const question = await AiMessage.findOne({ trip: tripId, author: authorId, clientId }).lean();
  if (!question) return null;
  const answer = await AiMessage.findOne({ trip: tripId, _id: { $gt: question._id } })
    .sort({ _id: 1 })
    .lean();
  return answer?.role === 'assistant' ? [question, answer] : [question];
};

// Or the stored pair, when the same clientId raced in.
export const saveExchange = async ({ trip, user, text, clientId, answer, suggestions }) => {
  try {
    const saved = await AiMessage.insertMany(
      [
        { trip: trip._id, author: user._id, role: 'user', text, clientId },
        {
          trip: trip._id,
          author: null,
          role: 'assistant',
          text: answer.slice(0, LIMITS.aiAnswerMaxChars),
          ...(suggestions.length ? { suggestions } : {}),
        },
      ],
      { ordered: true },
    );
    return { messages: saved.map((d) => d.toObject()), created: true };
  } catch (err) {
    if (isDuplicate(err)) {
      const pair = await storedPair(trip._id, user._id, clientId);
      if (pair) return { messages: pair, created: false };
    }
    await AiMessage.deleteOne({ trip: trip._id, author: user._id, clientId }).catch(() => {});
    throw err;
  }
};

export const recent = async (tripId) =>
  (
    await AiMessage.find({ trip: tripId }).sort({ _id: -1 }).limit(LIMITS.aiHistoryMessages).lean()
  ).reverse();

export const deleteForTrip = (tripId) => AiMessage.deleteMany({ trip: tripId });

// Their questions in other people's trips stay and show "Deleted user".
export const anonymize = (userId) =>
  AiMessage.updateMany({ author: userId, role: 'user' }, { $set: { author: null } });
