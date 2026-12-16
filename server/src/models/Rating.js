import mongoose from 'mongoose';
import { LIMITS } from '../config/plans.js';

const { ObjectId } = mongoose.Schema.Types;

const ratingSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    xid: { type: String, required: true, trim: true, maxlength: [64, 'xid too long'] },
    rating: {
      type: Number,
      required: true,
      min: LIMITS.ratingMin,
      max: LIMITS.ratingMax,
      validate: [Number.isInteger, 'rating must be an integer'],
    },
    review: {
      type: String,
      trim: true,
      maxlength: [LIMITS.reviewMaxChars, 'review too long'],
    },
    // Set only when the stars or the text change; updatedAt changes on every save.
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

ratingSchema.index({ xid: 1, user: 1 }, { unique: true });
ratingSchema.index({ user: 1 });
// Reviews panel paging; an edit keeps _id, so the order is by first save.
ratingSchema.index(
  { xid: 1, _id: -1 },
  { partialFilterExpression: { review: { $type: 'string' } } },
);

export default mongoose.model('Rating', ratingSchema);
