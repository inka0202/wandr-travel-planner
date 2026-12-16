import mongoose from 'mongoose';
import { LIMITS } from '../config/plans.js';

const { ObjectId } = mongoose.Schema.Types;

// An author that still exists; null is the assistant, or a deleted account on a question.
const HAS_AUTHOR = { author: { $type: 'objectId' } };

const suggestionSchema = new mongoose.Schema(
  {
    xid: { type: String, required: true, maxlength: 64 },
    name: { type: String, required: true, maxlength: 200 },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    kind: { type: String, maxlength: 60 },
  },
  { _id: false },
);

const aiMessageSchema = new mongoose.Schema(
  {
    trip: { type: ObjectId, ref: 'Trip', required: true },
    author: { type: ObjectId, ref: 'User', default: null },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: [LIMITS.aiAnswerMaxChars, 'text too long'],
    },
    suggestions: {
      type: [suggestionSchema],
      default: undefined,
      validate: [(v) => !v || v.length <= LIMITS.aiSuggestionsMax, 'too many suggestions'],
    },
    clientId: { type: String, maxlength: [LIMITS.chatClientIdMaxChars, 'clientId too long'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

aiMessageSchema.index({ trip: 1, _id: 1 });
// A resent question with the same clientId is never answered twice.
aiMessageSchema.index(
  { trip: 1, author: 1, clientId: 1 },
  { unique: true, partialFilterExpression: HAS_AUTHOR },
);
aiMessageSchema.index({ author: 1 }, { partialFilterExpression: HAS_AUTHOR });

export default mongoose.model('AiMessage', aiMessageSchema);
