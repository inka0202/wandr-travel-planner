import mongoose from 'mongoose';
import Rating from '../models/Rating.js';
import User from '../models/User.js';
import { LIMITS } from '../config/plans.js';

// Only this module uses the Rating model (guard test). Averages are never cached.

const NO_SUMMARY = { average: null, count: 0, mine: null };

const round1 = (n) => Math.round(n * 10) / 10;

const isDuplicateKey = (err) => err?.code === 11000;

export const summaries = async (xids, user) => {
  const unique = [...new Set(xids)];
  if (!unique.length) return new Map();
  const [groups, own] = await Promise.all([
    Rating.aggregate([
      { $match: { xid: { $in: unique } } },
      { $group: { _id: '$xid', average: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]),
    user
      ? Rating.find({ xid: { $in: unique }, user: user._id })
          .select('xid rating')
          .lean()
      : [],
  ]);
  const mine = new Map(own.map((r) => [r.xid, r.rating]));
  return new Map(
    groups.map((g) => [
      g._id,
      { average: round1(g.average), count: g.count, mine: mine.get(g._id) ?? null },
    ]),
  );
};

// Unrounded, unlike summaries().
export const totals = async (xids) => {
  const unique = [...new Set(xids)];
  if (!unique.length) return new Map();
  const groups = await Rating.aggregate([
    { $match: { xid: { $in: unique } } },
    { $group: { _id: '$xid', sum: { $sum: '$rating' }, count: { $sum: 1 } } },
  ]);
  return new Map(groups.map((g) => [g._id, { sum: g.sum, count: g.count }]));
};

const summaryOf = async (xid, user) => (await summaries([xid], user)).get(xid) ?? NO_SUMMARY;

// Literal values, so a review that starts with "$" is never read as a field path.
const upsert = ({ user, xid, rating, review }) =>
  Rating.findOneAndUpdate(
    { xid, user: user._id },
    [
      {
        $set: {
          editedAt: {
            $cond: [
              {
                $and: [
                  { $ne: [{ $type: '$createdAt' }, 'missing'] },
                  {
                    $or: [
                      { $ne: ['$rating', rating] },
                      { $ne: [{ $ifNull: ['$review', null] }, { $literal: review }] },
                    ],
                  },
                ],
              },
              '$$NOW',
              { $ifNull: ['$editedAt', null] },
            ],
          },
          user: new mongoose.Types.ObjectId(String(user._id)),
          xid: { $literal: xid },
          rating,
          review: review === null ? '$$REMOVE' : { $literal: review },
          createdAt: { $ifNull: ['$createdAt', '$$NOW'] },
          updatedAt: '$$NOW',
        },
      },
    ],
    { upsert: true, new: true, lean: true, timestamps: false },
  );

const ownView = (r) =>
  r && {
    rating: r.rating,
    review: r.review ?? null,
    createdAt: r.createdAt,
    edited: Boolean(r.editedAt),
  };

export const save = async ({ user, xid, rating, review }) => {
  let doc;
  try {
    doc = await upsert({ user, xid, rating, review });
  } catch (err) {
    // A parallel first save inserted it: this one becomes an update.
    if (!isDuplicateKey(err)) throw err;
    doc = await upsert({ user, xid, rating, review });
  }
  return { mine: ownView(doc), summary: await summaryOf(xid, user) };
};

export const remove = async ({ user, xid }) => {
  await Rating.deleteOne({ xid, user: user._id });
  return { summary: await summaryOf(xid, user) };
};

export const reviews = async ({ xid, user, before }) => {
  const filter = { xid, review: { $type: 'string' } };
  if (user) filter.user = { $ne: user._id };
  if (before) filter._id = { $lt: new mongoose.Types.ObjectId(before) };

  const [own, page, summary] = await Promise.all([
    user ? Rating.findOne({ xid, user: user._id }).lean() : null,
    Rating.find(filter)
      .sort({ _id: -1 })
      .limit(LIMITS.reviewsPageSize + 1)
      .lean(),
    summaryOf(xid, user),
  ]);
  const hasMore = page.length > LIMITS.reviewsPageSize;
  const shown = page.slice(0, LIMITS.reviewsPageSize);

  const authors = await User.find({ _id: { $in: shown.map((r) => r.user) } })
    .select('displayName')
    .lean();
  const names = new Map(authors.map((u) => [String(u._id), u.displayName || null]));

  return {
    own: ownView(own),
    reviews: shown.map((r) => ({
      id: String(r._id),
      name: names.get(String(r.user)) ?? null,
      rating: r.rating,
      review: r.review,
      createdAt: r.createdAt,
      edited: Boolean(r.editedAt),
    })),
    hasMore,
    summary,
  };
};

export const deleteForUser = (userId) => Rating.deleteMany({ user: userId });
