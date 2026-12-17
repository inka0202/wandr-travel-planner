import mongoose from 'mongoose';
import { EMAIL_RE } from '../utils/email.js';
import { LIMITS } from '../config/plans.js';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_RE, 'Invalid email address'],
    },
    passwordHash: { type: String, required: true, select: false },
    displayName: {
      type: String,
      trim: true,
      maxlength: [60, 'displayName cannot exceed 60 characters'],
    },
    // Partners only; required at sign-up by the validator.
    organisationName: {
      type: String,
      trim: true,
      maxlength: [LIMITS.organisationNameMaxChars, 'organisationName too long'],
    },
    // Matches the token's `tv`; +1 logs out every session.
    tokenVersion: { type: Number, default: 0, min: 0 },
    // Set when deletion starts; blocks login.
    deletingAt: { type: Date, default: null },
    accountType: { type: String, enum: ['user', 'partner'], default: 'user' },
    emailVerifiedAt: { type: Date, default: null },
    isAdmin: { type: Boolean, default: false },
    termsAcceptedAt: { type: Date, default: null },
    ownedTrips: {
      manual: { type: Number, default: 0, min: 0 },
      ai: { type: Number, default: 0, min: 0 },
    },
    stripe: {
      customerId: String,
      subscriptionId: String,
      status: String,
      priceId: String,
      currentPeriodEnd: Date,
      cancelAtPeriodEnd: Boolean,
      endedAt: Date,
      syncedAt: Date,
    },
    // Written only by services/pushService.js.
    pushSubscriptions: {
      type: [
        {
          _id: false,
          endpoint: { type: String, required: true },
          p256dh: { type: String, required: true },
          auth: { type: String, required: true },
          createdAt: { type: Date, required: true },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.stripe;
        delete ret.pushSubscriptions;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index(
  { 'stripe.customerId': 1 },
  { unique: true, partialFilterExpression: { 'stripe.customerId': { $type: 'string' } } },
);

export default mongoose.model('User', userSchema);
