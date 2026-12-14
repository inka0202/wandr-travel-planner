import mongoose from 'mongoose';
import { LIMITS } from '../config/plans.js';

// Anonymous: no user ID, no IP, no text from the browser.
const searchLogSchema = new mongoose.Schema(
  {
    placeKey: { type: String, required: true },
    searchedOn: { type: String, required: true },
    startDate: { type: String, default: null },
    endDate: { type: String, default: null },
  },
  { versionKey: false, timestamps: { createdAt: true, updatedAt: false } },
);

searchLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: LIMITS.searchLogDays * 24 * 60 * 60 },
);

export default mongoose.model('SearchLog', searchLogSchema, 'searchlogs');
