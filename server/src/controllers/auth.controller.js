import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { generateToken } from '../utils/generateToken.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { planKeyOf } from '../utils/plan.js';
import { PLANS, LIMITS } from '../config/plans.js';

const SALT_ROUNDS = 12;

const UI_LIMITS = Object.freeze({
  chatMessageMaxChars: LIMITS.chatMessageMaxChars,
  aiMessageMaxChars: LIMITS.aiMessageMaxChars,
  reviewMaxChars: LIMITS.reviewMaxChars,
  ratingMin: LIMITS.ratingMin,
  ratingMax: LIMITS.ratingMax,
  tripTitleMaxChars: LIMITS.tripTitleMaxChars,
  attractionsPerTrip: LIMITS.attractionsPerTrip,
});

// The only user fields sent to the client.
const publicUser = (user) => ({
  _id: user._id,
  email: user.email,
  displayName: user.displayName ?? null,
  accountType: user.accountType,
  emailVerified: Boolean(user.emailVerifiedAt),
  isAdmin: user.isAdmin,
  needsTerms: !user.termsAcceptedAt,
});

export const register = asyncHandler(async (req, res) => {
  const { email, password, displayName } = req.body;

  // Pre-check before expensive bcrypt hash; also gives a specific EMAIL_EXISTS code
  const exists = await User.findOne({ email });
  if (exists) throw new ApiError(409, 'Email already in use', 'EMAIL_EXISTS');

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  // TODO(verification): drop emailVerifiedAt here once email verification exists.
  const user = await User.create({ email, passwordHash, displayName, emailVerifiedAt: new Date() });

  const token = generateToken(user);
  res.status(201).json({ user: publicUser(user), token });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // +passwordHash because the schema has select: false on it
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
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
    trips: { manual, ai, overFreeLimit: key === 'free' && (manual > free.manual || ai > free.ai) },
    billing: {
      status: stripe.status ?? null,
      currentPeriodEnd: stripe.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: stripe.cancelAtPeriodEnd ?? false,
      paymentFailed: stripe.status === 'past_due',
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  // localStorage auth: logout is client-side (clear token). Server returns 200
  // so the client has a consistent flow and a hook for a future blacklist.
  res.json({ message: 'Logged out' });
});
