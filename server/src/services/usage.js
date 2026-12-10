import Usage from '../models/Usage.js';

// Check and count in one operation, so parallel requests can't pass the limit.
export const incrementIfBelow = async (id, limit, expiresAt) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await Usage.findOneAndUpdate(
        { _id: id, count: { $lt: limit } },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
        { upsert: true, new: true },
      ).lean();
      return { ok: true, count: doc.count };
    } catch (err) {
      // 11000: the counter is at the limit, or two first upserts raced. Retry once.
      if (err.code !== 11000) throw err;
    }
  }
  return { ok: false };
};

export const decrement = (id) =>
  Usage.updateOne({ _id: id, count: { $gt: 0 } }, { $inc: { count: -1 } });

export const getCount = async (id) => {
  const doc = await Usage.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
  return doc?.count ?? 0;
};
