import mongoose from 'mongoose';
import { LIMITS } from '../config/plans.js';

const { ObjectId } = mongoose.Schema.Types;

// A sender that still exists; null means a deleted account or a system message.
const HAS_SENDER = { sender: { $type: 'objectId' } };

const messageSchema = new mongoose.Schema(
  {
    trip: { type: ObjectId, ref: 'Trip', required: true },
    sender: { type: ObjectId, ref: 'User', default: null },
    kind: { type: String, enum: ['user', 'system'], required: true },
    // maxlength counts UTF-16 units, the same as the client's counter.
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: [LIMITS.chatMessageMaxChars, 'text too long'],
    },
    clientId: {
      type: String,
      maxlength: [LIMITS.chatClientIdMaxChars, 'clientId too long'],
    },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

messageSchema.index({ trip: 1, _id: 1 });
// Retry with the same clientId never stores a second copy.
messageSchema.index(
  { trip: 1, sender: 1, clientId: 1 },
  { unique: true, partialFilterExpression: HAS_SENDER },
);
messageSchema.index({ sender: 1 }, { partialFilterExpression: HAS_SENDER });

export default mongoose.model('Message', messageSchema);
