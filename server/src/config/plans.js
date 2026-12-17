import { WARSAW, PACIFIC } from '../utils/days.js';

const deepFreeze = (obj) => {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
};

const MINUTE = 60 * 1000;
const NO_TRIPS = { manual: 0, ai: 0, total: 0 };

const GUEST = {
  searchesPerDay: 30,
  trips: NO_TRIPS,
  keepsDraft: true,
  aiMessagesPerDay: 0,
  aiScope: null,
  canRate: false,
  canBeMember: false,
  canCopy: false,
  canShare: false,
  maxMembers: 0,
  folders: false,
  compare: null,
  alerts: false,
  aiTripPrompt: null,
  canBuyPlus: false,
  reports: false,
};

export const PLANS = deepFreeze({
  guest: { ...GUEST },
  unverified: { ...GUEST },
  free: {
    ...GUEST,
    searchesPerDay: 60,
    trips: { manual: 2, ai: 1, total: 3 },
    keepsDraft: false,
    aiMessagesPerDay: 5,
    aiScope: 'ownAiTrip',
    canRate: true,
    canBeMember: true,
    canCopy: true,
    aiTripPrompt: 'popup',
    canBuyPlus: true,
  },
  plus: {
    ...GUEST,
    searchesPerDay: 150,
    // null = no cap of its own, only the total
    trips: { manual: null, ai: null, total: 100 },
    keepsDraft: false,
    aiMessagesPerDay: 25,
    aiScope: 'aiTrips',
    canRate: true,
    canBeMember: true,
    canCopy: true,
    canShare: true,
    maxMembers: 8,
    folders: true,
    compare: { min: 2, max: 3 },
    alerts: true,
    aiTripPrompt: 'small',
  },
  partner: {
    ...GUEST,
    // Refused by account type before counting, unverified Partners too.
    searchesPerDay: 0,
    keepsDraft: false,
    reports: true,
  },
});

export const LIMITS = deepFreeze({
  chatMessageMaxChars: 1000,
  // The chat input shows its counter from here on.
  chatCounterFromChars: 900,
  chatPageSize: 50,
  // Most messages one catch-up request returns after a reconnect.
  chatCatchUpMax: 200,
  // Unread counters show "99+" above this.
  chatUnreadMax: 99,
  // Open Socket.IO connections per user; a newer one stops the oldest.
  socketsPerUser: 5,
  socketFrameMaxBytes: 16 * 1024,
  chatClientIdMaxChars: 64,
  aiMessageMaxChars: 2000,
  reviewMaxChars: 500,
  folderNameMaxChars: 60,
  organisationNameMinChars: 2,
  organisationNameMaxChars: 100,
  reviewCounterFromChars: 450,
  reviewsPageSize: 20,
  ratingMin: 1,
  ratingMax: 5,
  tripTitleMaxChars: 100,
  tripNotesMaxChars: 1000,
  // Inclusive: Nov 1 → Nov 30 is 30 days.
  tripMaxDays: 30,
  tripMaxYearsAhead: 2,
  attractionsPerTrip: 50,
  // Comparison: the best average daily high is the one closest to this.
  compareComfortC: { min: 18, max: 24 },
  // Trips the app keeps on a device for offline reading; the least recently opened goes first.
  offlineTrips: 10,
  // A new device past this replaces the oldest.
  pushSubscriptionsPerUser: 5,
  formerMembersPerTrip: 50,
  verifyTokenHours: 24,
  resetTokenMinutes: 30,
  // Inclusive, like tripMaxDays.
  reports: { maxDays: 366 },
  alertEmailsPerDay: 1,
  alerts: {
    rainExpectedPct: 60,
    rainNotExpectedPct: 40,
    // Only for a first reference between the two thresholds.
    rainBaselineSplitPct: 50,
    tempDeltaC: 5,
    maxLocations: 500,
    changesInWords: 2,
    pushTtlHours: 24,
  },
  aiTripPrompt: { perSearch: 1, notNowPerSession: 2 },
  aiToolRoundsMax: 3,
  aiHistoryMessages: 10,
  aiRequestTimeoutMs: 20_000,
  // The whole message: every round and lookup.
  aiDeadlineMs: 60_000,
  // Longer than the deadline plus one lookup, so the server has finished by then.
  aiClientWaitMs: 75_000,
  aiStillWorkingMs: 20_000,
  aiCounterFromChars: 1800,
  aiPageSize: 30,
  aiCatchUpMax: 200,
  aiSuggestionsMax: 10,
  aiAnswerMaxChars: 8000,
  // Thinking tokens count against this too.
  aiMaxOutputTokens: 2048,
  geocodeNotFoundTtlHours: 24,
  geocodeCacheTtlHours: 7 * 24,
  attractionsCacheTtlHours: 24,
  attractionRadiiMeters: [5000],
  searchLogDays: 30,
  plusCheckoutMinutes: 30,
  stripePricesCacheTtlMinutes: 60,
  stripeEventDays: 30,
});

export const BUDGETS = deepFreeze({
  geocode: { perDay: 8000, zone: WARSAW },
  opentripmap: { perDay: 4500, zone: WARSAW },
  // 80% of Google's 500, on Google's Pacific day
  gemini: { perDay: 400, zone: PACIFIC },
  // Sending stops at these totals per priority, so priority 1 always has room.
  email: { perDay: 290, zone: WARSAW, stopAfter: { 1: 290, 2: 220, 3: 150 } },
});

export const BURST = deepFreeze({
  login: { limit: 10, windowMs: 15 * MINUTE },
  register: { limit: 5, windowMs: 60 * MINUTE },
  resendVerification: { perUser: 3, perIp: 10, windowMs: 60 * MINUTE },
  forgotPassword: { limit: 5, windowMs: 60 * MINUTE },
  // Per account, silent: further requests get the normal answer and send nothing.
  forgotPasswordAccount: { limit: 3, windowMs: 60 * MINUTE },
  authToken: { limit: 20, windowMs: 15 * MINUTE },
  geocode: { limit: 30, windowMs: 15 * MINUTE },
  search: { limit: 30, windowMs: 15 * MINUTE },
  trips: { limit: 200, windowMs: 15 * MINUTE },
  // Per owner account, on top of `trips` per IP.
  invites: { limit: 20, windowMs: 15 * MINUTE },
  public: { limit: 60, windowMs: 15 * MINUTE },
  ai: { limit: 10, windowMs: 5 * MINUTE },
  // Reads only; rating writes use `trips`.
  ratings: { limit: 120, windowMs: 15 * MINUTE },
  billing: { limit: 10, windowMs: 15 * MINUTE },
  // Per Partner account.
  reports: { limit: 60, windowMs: 15 * MINUTE },
  socketConnect: { limit: 20, windowMs: MINUTE },
  jobs: { limit: 30, windowMs: 60 * MINUTE },
  // In memory; idle users are dropped once more than pruneAbove are tracked.
  chatSend: { limit: 10, windowMs: 10 * 1000, pruneAbove: 10_000 },
});
