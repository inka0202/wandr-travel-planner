import mongoose from 'mongoose';

// _id carries the day, e.g. 'search:u:<userId>:2026-12-10' or 'budget:geocode:2026-12-10'.
const usageSchema = new mongoose.Schema(
  {
    _id: { type: String },
    count: { type: Number, required: true, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

usageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Usage', usageSchema, 'usage');
