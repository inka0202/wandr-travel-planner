import RateLimit from '../models/RateLimit.js';
import { hashIp } from '../utils/ipHash.js';

// express-rate-limit store on MongoDB, so counts survive restarts. Errors are
// not swallowed: failing open would switch off the login brute-force limit.
export class MongoRateLimitStore {
  localKeys = false;

  constructor(name) {
    this.name = name;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  id(key) {
    return `${this.name}:${hashIp(key)}`;
  }

  // One round trip: count up inside the window, otherwise start a new one.
  async increment(key) {
    const now = new Date();
    const open = { $gt: ['$resetAt', now] };
    const doc = await RateLimit.collection.findOneAndUpdate(
      { _id: this.id(key) },
      [
        {
          $set: {
            count: { $cond: [open, { $add: ['$count', 1] }, 1] },
            resetAt: { $cond: [open, '$resetAt', new Date(now.getTime() + this.windowMs)] },
          },
        },
        { $set: { expiresAt: '$resetAt' } },
      ],
      { upsert: true, returnDocument: 'after' },
    );
    return { totalHits: doc.count, resetTime: doc.resetAt };
  }

  async get(key) {
    const doc = await RateLimit.findOne({ _id: this.id(key), resetAt: { $gt: new Date() } }).lean();
    return doc ? { totalHits: doc.count, resetTime: doc.resetAt } : undefined;
  }

  async decrement(key) {
    await RateLimit.updateOne(
      { _id: this.id(key), count: { $gt: 0 }, resetAt: { $gt: new Date() } },
      { $inc: { count: -1 } },
    );
  }

  async resetKey(key) {
    await RateLimit.deleteOne({ _id: this.id(key) });
  }
}
