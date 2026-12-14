import mongoose from 'mongoose';

// _id is a keyed hash of subject|place|dates|day: it reveals neither the person nor the place.
const searchKeySchema = new mongoose.Schema(
  {
    _id: { type: String },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

searchKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('SearchKey', searchKeySchema, 'searchkeys');
