import User from '../models/User.js';
import { LIMITS } from '../config/plans.js';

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
