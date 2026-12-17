import User from '../models/User.js';
import { LIMITS } from '../config/plans.js';
import { pushProvider } from './pushProvider.js';

// One write: drops this device's old entry, appends it, keeps the newest LIMITS entries.
export const subscribe = async (userId, { endpoint, p256dh, auth }) => {
  await User.updateOne({ _id: userId }, [
    {
      $set: {
        pushSubscriptions: {
          $slice: [
            {
              $concatArrays: [
                {
                  $filter: {
                    input: { $ifNull: ['$pushSubscriptions', []] },
                    cond: { $ne: ['$$this.endpoint', { $literal: endpoint }] },
                  },
                },
                [
                  {
                    endpoint: { $literal: endpoint },
                    p256dh: { $literal: p256dh },
                    auth: { $literal: auth },
                    createdAt: '$$NOW',
                  },
                ],
              ],
            },
            -LIMITS.pushSubscriptionsPerUser,
          ],
        },
      },
    },
  ]);
};

export const unsubscribe = async (userId, endpoint) => {
  await User.updateOne({ _id: userId }, { $pull: { pushSubscriptions: { endpoint } } });
};

const GONE = new Set([404, 410]);

export const send = async (userId, payload) => {
  const result = { delivered: 0, gone: 0, failed: 0 };
  if (!pushProvider.isConfigured()) return result;
  const user = await User.findById(userId).select('pushSubscriptions').lean();
  const gone = [];
  for (const { endpoint, p256dh, auth } of user?.pushSubscriptions ?? []) {
    try {
      await pushProvider.send({ endpoint, keys: { p256dh, auth } }, payload, {
        ttlSeconds: LIMITS.alerts.pushTtlHours * 3600,
      });
      result.delivered += 1;
    } catch (err) {
      if (GONE.has(err?.statusCode)) gone.push(endpoint);
      else result.failed += 1;
    }
  }
  if (gone.length) {
    result.gone = gone.length;
    await User.updateOne(
      { _id: userId },
      { $pull: { pushSubscriptions: { endpoint: { $in: gone } } } },
    );
  }
  return result;
};

export const removeAll = (userId) =>
  User.updateOne({ _id: userId }, { $set: { pushSubscriptions: [] } });

// keepUserIds: owners with a trip that has alerts on.
export const removeUnused = (keepUserIds) =>
  User.updateMany(
    { 'pushSubscriptions.0': { $exists: true }, _id: { $nin: keepUserIds } },
    { $set: { pushSubscriptions: [] } },
  );
