import { validationResult } from 'express-validator';
import User from '../models/User.js';
import { generateToken } from '../utils/generateToken.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { planKeyOf } from '../utils/plan.js';
import { publicUser } from '../utils/publicUser.js';
import { PLANS, LIMITS } from '../config/plans.js';
import { consume, revokeAll } from '../utils/authTokens.js';
import { hashPassword, checkPassword } from '../utils/password.js';
import { sendVerificationEmail, emailErrorCode } from '../services/verificationService.js';
import { hasRoom } from '../services/emailService.js';
import { startReset } from '../services/passwordResetService.js';
import { searchesToday } from '../services/searchCounter.js';
import { messagesToday } from '../services/aiService.js';
import { dayKey, nextMidnight, WARSAW } from '../utils/days.js';
import { intervalOf } from '../services/billingService.js';
import { countSharedOwned } from '../services/tripService.js';
import { hasAny as hasFolders } from '../services/folderService.js';

const UI_LIMITS = Object.freeze({
  chatMessageMaxChars: LIMITS.chatMessageMaxChars,
  chatCounterFromChars: LIMITS.chatCounterFromChars,
  chatUnreadMax: LIMITS.chatUnreadMax,
  aiMessageMaxChars: LIMITS.aiMessageMaxChars,
  aiCounterFromChars: LIMITS.aiCounterFromChars,
  aiClientWaitMs: LIMITS.aiClientWaitMs,
  aiStillWorkingMs: LIMITS.aiStillWorkingMs,
  aiSuggestionsMax: LIMITS.aiSuggestionsMax,
  aiTripPrompt: LIMITS.aiTripPrompt,
  reviewMaxChars: LIMITS.reviewMaxChars,
  reviewCounterFromChars: LIMITS.reviewCounterFromChars,
  folderNameMaxChars: LIMITS.folderNameMaxChars,
  ratingMin: LIMITS.ratingMin,
  ratingMax: LIMITS.ratingMax,
  tripTitleMaxChars: LIMITS.tripTitleMaxChars,
  tripNotesMaxChars: LIMITS.tripNotesMaxChars,
  tripMaxDays: LIMITS.tripMaxDays,
  tripMaxYearsAhead: LIMITS.tripMaxYearsAhead,
  attractionsPerTrip: LIMITS.attractionsPerTrip,
  compareComfortC: LIMITS.compareComfortC,
  offlineTrips: LIMITS.offlineTrips,
  organisationNameMinChars: LIMITS.organisationNameMinChars,
  organisationNameMaxChars: LIMITS.organisationNameMaxChars,
  reports: LIMITS.reports,
});

// `fields` is an explicit pick, never the raw body.
const createAccount = async (res, { email, password }, fields) => {
  // Pre-check before expensive bcrypt hash; also gives a specific EMAIL_EXISTS code
  const exists = await User.findOne({ email });
  if (exists) throw new ApiError(409, 'Email already in use', 'EMAIL_EXISTS');

  const passwordHash = await hashPassword(password);
  const user = await User.create({ email, passwordHash, ...fields, termsAcceptedAt: new Date() });

  // Registration never fails because of email: the banner offers Resend.
  let sendResult;
  try {
    sendResult = await sendVerificationEmail(user);
  } catch {
    console.error('[auth]', JSON.stringify({ step: 'registerVerificationEmail' }));
    sendResult = { sent: false, reason: 'PROVIDER' };
  }

  const token = generateToken(user);
  res.status(201).json({
    user: publicUser(user),
    token,
    emailSent: sendResult.sent,
    ...(!sendResult.sent && { emailError: emailErrorCode(sendResult.reason) }),
  });
};

export const register = asyncHandler(async (req, res) => {
  await createAccount(res, req.body, { displayName: req.body.displayName });
});

export const registerPartner = asyncHandler(async (req, res) => {
  await createAccount(res, req.body, {
    accountType: 'partner',
    organisationName: req.body.organisationName,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // +passwordHash because the schema has select: false on it
  const user = await User.findOne({ email }).select('+passwordHash');
  // Unknown or being deleted: the dummy compare keeps the answer and its timing the same.
  const active = user && !user.deletingAt;
  const matches = await checkPassword(password, active ? user.passwordHash : null);
  if (!matches) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const token = generateToken(user);
  res.json({ user: publicUser(user), token });
});

export const me = asyncHandler(async (req, res) => {
  // verifyJWT already attached req.user
  const user = req.user;
  const key = planKeyOf(user);
  const { manual = 0, ai = 0 } = user.ownedTrips ?? {};
  const free = PLANS.free.trips;
  const stripe = user.stripe ?? {};

  res.json({
    user: publicUser(user),
    plan: { key, limits: PLANS[key], fixed: UI_LIMITS },
    usage: {
      searchesToday: await searchesToday(user),
      aiMessagesToday: await messagesToday(user),
      resetsAt: nextMidnight(WARSAW),
    },
    trips: {
      manual,
      ai,
      overFreeLimit: key === 'free' && (manual > free.manual || ai > free.ai),
      sharedOwned: await countSharedOwned(user._id),
      // On Free too, so M30 shows without sending the folders.
      hasFolders: await hasFolders(user._id),
    },
    billing: {
      status: stripe.status ?? null,
      currentPeriodEnd: stripe.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: stripe.cancelAtPeriodEnd ?? false,
      paymentFailed: stripe.status === 'past_due',
      interval: intervalOf(stripe.priceId),
      currentPeriodEndDay: stripe.currentPeriodEnd ? dayKey(WARSAW, stripe.currentPeriodEnd) : null,
      // The client's key for dismissing the downgrade banner.
      endedAt: stripe.endedAt ?? null,
    },
  });
});

const tokenInvalid = () => new ApiError(400, 'Token invalid or expired', 'TOKEN_INVALID');

// Confirms the account the link belongs to, never the session's; logs nobody in.
export const verifyEmail = asyncHandler(async (req, res) => {
  const record = await consume(req.body?.token, 'verify');
  if (!record) throw tokenInvalid();

  const { matchedCount } = await User.updateOne(
    { _id: record.user, deletingAt: null, emailVerifiedAt: null },
    { $set: { emailVerifiedAt: new Date() } },
  );
  if (!matchedCount && !(await User.exists({ _id: record.user, deletingAt: null }))) {
    throw tokenInvalid();
  }
  res.json({});
});

export const resendVerification = asyncHandler(async (req, res) => {
  if (req.user.emailVerifiedAt) {
    throw new ApiError(409, 'Email already verified', 'ALREADY_VERIFIED');
  }
  const result = await sendVerificationEmail(req.user);
  if (!result.sent) {
    throw new ApiError(503, 'Verification email not sent', emailErrorCode(result.reason));
  }
  res.json({});
});

export const logout = asyncHandler(async (req, res) => {
  // localStorage auth: logout is client-side (clear token). Server returns 200
  // so the client has a consistent flow and a hook for a future blacklist.
  res.json({ message: 'Logged out' });
});

// The same answer, in the same time, for every address (NFR-S6). The lookup and the email
// happen after the response is sent.
export const forgotPassword = asyncHandler(async (req, res) => {
  // Checked before any lookup, so a used-up budget answers everyone the same (M41).
  if (!(await hasRoom(1))) {
    throw new ApiError(503, 'Email budget used up', 'EMAIL_BUDGET_EXHAUSTED');
  }
  const { email } = req.body ?? {};
  const valid = validationResult(req).isEmpty() && typeof email === 'string';
  res.json({});
  startReset(valid ? email : null);
});

// Logs out every session, this device included (tokenVersion + 1). Doesn't confirm the email.
export const resetPassword = asyncHandler(async (req, res) => {
  const record = await consume(req.body?.token, 'reset');
  if (!record) throw tokenInvalid();

  const passwordHash = await hashPassword(req.body.password);
  const { matchedCount } = await User.updateOne(
    { _id: record.user, deletingAt: null },
    { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
  );
  if (!matchedCount) throw tokenInvalid();

  // Other reset links die with the old password; verification links stay valid.
  await revokeAll(record.user, 'reset');
  res.json({});
});
