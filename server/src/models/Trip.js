import mongoose from 'mongoose';
import { LIMITS, PLANS } from '../config/plans.js';

const { ObjectId } = mongoose.Schema.Types;

const attractionSchema = new mongoose.Schema(
  {
    // Limits mirror trip.validators.js. Custom messages never include {VALUE}.
    xid: { type: String, required: true, trim: true, maxlength: [64, 'xid too long'] },
    name: { type: String, required: true, trim: true, maxlength: [200, 'name too long'] },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    kind: { type: String, trim: true, maxlength: [60, 'kind too long'] },
    address: { type: String, trim: true, maxlength: [300, 'address too long'] },
  },
  { _id: true, timestamps: false },
);

const memberSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'editor', 'viewer'], required: true },
    addedAt: { type: Date, required: true },
    // null = "New" badge
    seenAt: { type: Date, default: null },
    // Last chat message read; null = every message counts as unread.
    lastReadId: { type: ObjectId, default: null },
    folder: { type: ObjectId, ref: 'Folder', default: null },
  },
  { _id: false },
);

const formerMemberSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    // Display name when they went; null = "A Wandr user"
    name: { type: String, default: null, maxlength: 60 },
    reason: { type: String, enum: ['removed', 'left'], required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const shareLinkSchema = new mongoose.Schema(
  {
    token: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

// What the owner and the chat last heard about a trip day; null = no reference yet.
const alertReferenceSchema = new mongoose.Schema(
  {
    rain: { type: Boolean, default: null },
    tempMax: { type: Number, default: null },
    snow: { type: Boolean, default: null },
    storm: { type: Boolean, default: null },
  },
  { _id: false },
);

const alertDaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    owner: { type: alertReferenceSchema, default: null },
    chat: { type: alertReferenceSchema, default: null },
  },
  { _id: false },
);

const tripSchema = new mongoose.Schema(
  {
    // Replaced by owner + members; written until the contract step.
    user: {
      type: ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    owner: { type: ObjectId, ref: 'User' },
    origin: { type: String, enum: ['manual', 'ai', 'copy'] },
    title: { type: String, trim: true, maxlength: [LIMITS.tripTitleMaxChars, 'title too long'] },
    destination: {
      name: { type: String, required: true, trim: true, maxlength: [100, 'name too long'] },
      country: { type: String, trim: true, maxlength: [80, 'country too long'] },
      latitude: { type: Number, required: true, min: -90, max: 90 },
      longitude: { type: Number, required: true, min: -180, max: 180 },
      timezone: { type: String, trim: true, maxlength: [64, 'timezone too long'] },
      placeId: { type: String, trim: true, maxlength: [64, 'placeId too long'] },
    },
    startDate: { type: Date, required: true },
    endDate: {
      type: Date,
      required: true,
      validate: {
        validator: function (v) {
          // In an update validator `this` is the query, not the trip.
          const start =
            this instanceof mongoose.Query ? this.getUpdate()?.$set?.startDate : this.startDate;
          return start == null || v >= new Date(start);
        },
        message: 'endDate must be on or after startDate',
      },
    },
    notes: { type: String, trim: true, maxlength: [LIMITS.tripNotesMaxChars, 'notes too long'] },
    savedAttractions: {
      type: [attractionSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= LIMITS.attractionsPerTrip,
        message: `Maximum ${LIMITS.attractionsPerTrip} attractions per trip`,
      },
    },
    members: {
      type: [memberSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= PLANS.plus.maxMembers,
        message: `Maximum ${PLANS.plus.maxMembers} members per trip`,
      },
    },
    formerMembers: {
      type: [formerMemberSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= LIMITS.formerMembersPerTrip,
        message: `Maximum ${LIMITS.formerMembersPerTrip} former members per trip`,
      },
    },
    shareLink: { type: shareLinkSchema, default: null },
    version: { type: Number, default: 0, min: 0 },
    alerts: {
      enabled: { type: Boolean, default: false },
      // Set on every turn on; the job saves only if it is still the same.
      since: { type: Date, default: null },
      // The owner's subscription at the last run; another one starts a new baseline.
      planRef: { type: String, default: null },
      days: { type: [alertDaySchema], default: [] },
      lastCheckedAt: { type: Date, default: null },
    },
    copiedFrom: { type: ObjectId, ref: 'Trip', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

tripSchema.index({ user: 1, createdAt: -1 });
tripSchema.index({ owner: 1, origin: 1, createdAt: 1 });
tripSchema.index({ 'members.user': 1, createdAt: -1 });
tripSchema.index(
  { 'shareLink.token': 1 },
  { unique: true, partialFilterExpression: { 'shareLink.token': { $type: 'string' } } },
);
tripSchema.index(
  { 'alerts.enabled': 1, endDate: 1 },
  { partialFilterExpression: { 'alerts.enabled': true } },
);

export default mongoose.model('Trip', tripSchema);
