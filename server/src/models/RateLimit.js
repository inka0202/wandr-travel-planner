import mongoose from 'mongoose';

const rateLimitSchema = new mongoose.Schema(
  {
    _id: { type: String },
    count: { type: Number, required: true, min: 0 },
    resetAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('RateLimit', rateLimitSchema, 'ratelimits');
