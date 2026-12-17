import mongoose from 'mongoose';

const searchDailySchema = new mongoose.Schema(
  {
    day: { type: String, required: true },
    placeKey: { type: String, required: true },
    travelMonth: { type: String, required: true },
    count: { type: Number, required: true, default: 0, min: 0 },
  },
  { versionKey: false },
);

searchDailySchema.index({ day: 1, placeKey: 1, travelMonth: 1 }, { unique: true });
searchDailySchema.index({ placeKey: 1, day: 1 });

export default mongoose.model('SearchDaily', searchDailySchema, 'searchdaily');
