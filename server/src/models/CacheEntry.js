import mongoose from 'mongoose';

const cacheEntrySchema = new mongoose.Schema(
  {
    _id: { type: String },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
    notFound: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

cacheEntrySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('CacheEntry', cacheEntrySchema, 'cache');
