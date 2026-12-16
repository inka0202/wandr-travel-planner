import Trip from '../models/Trip.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { revokeAllForUser } from '../utils/authTokens.js';
import { removeAllOwned } from './tripService.js';
import { cancelAll } from './billingService.js';
import { anonymize } from './chatService.js';
import { anonymize as anonymizeAi } from './aiService.js';
import { deleteForUser as deleteRatings } from './ratingService.js';
import { deleteForUser as deleteFolders } from './folderService.js';
import { disconnectUser, memberRemoved } from '../socket/realtime.js';

// Architecture §9.5 for what exists today. Later features add their steps here (placements).
// Every step can be repeated without harm, so scripts/finish-deletions.js can run the whole
// list again.
const STEPS = [
  // From here on authenticate() and login refuse the user. An earlier date is kept.
  [
    'lock',
    (id) => User.updateOne({ _id: id, deletingAt: null }, { $set: { deletingAt: new Date() } }),
  ],
  // Closes open connections; authenticate() already refuses new ones.
  ['sockets', (id) => disconnectUser(id)],
  // Before any data goes, so a Stripe failure can still be undone.
  [
    'stripe',
    async (id) => {
      const user = await User.findById(id).select('stripe.customerId').lean();
      if (user?.stripe?.customerId) await cancelAll(user.stripe.customerId);
    },
  ],
  // Through tripService, so the trip cascades live in one place.
  ['ownedTrips', (id) => removeAllOwned(id)],
  // A membership change, not an access decision (§13.3). Not added to formerMembers.
  [
    'sharedTrips',
    async (id) => {
      const shared = await Trip.find({ 'members.user': id, owner: { $ne: id } })
        .select('_id')
        .lean();
      await Trip.updateMany(
        { 'members.user': id, owner: { $ne: id } },
        { $pull: { members: { user: id } } },
      );
      for (const { _id } of shared) memberRemoved(_id, id);
    },
  ],
  // Their messages in other people's trips stay and show "Deleted user".
  ['messages', (id) => anonymize(id)],
  ['aiMessages', (id) => anonymizeAi(id)],
  ['ratings', (id) => deleteRatings(id)],
  ['folders', (id) => deleteFolders(id)],
  ['authTokens', (id) => revokeAllForUser(id)],
  ['user', (id) => User.deleteOne({ _id: id })],
];

const LOCK = 'lock';
const STRIPE = 'stripe';

// Within one request a failed step is tried once more (decided 2026-12-11).
const twice = async (fn) => {
  try {
    return await fn();
  } catch {
    return await fn();
  }
};

/**
 * Deletes the account and everything it owns. Throws 500 ACCOUNT_DELETION_INCOMPLETE when a
 * step after the lock fails twice: the user stays locked out (deletingAt set) and the rest is
 * finished by hand with scripts/finish-deletions.js.
 * If the lock itself fails twice, nothing was changed and the error is thrown as it is.
 * Stripe down while this call holds the lock: the lock is lifted, 503, nothing deleted.
 */
export const deleteAccount = async (userId) => {
  let lockedHere = false;
  for (const [name, step] of STEPS) {
    try {
      const result = await twice(() => step(userId));
      if (name === LOCK) lockedHere = result.modifiedCount === 1;
    } catch (err) {
      if (name === LOCK) throw err;
      if (name === STRIPE && lockedHere && err instanceof ApiError && err.statusCode === 503) {
        const unlocked = await User.updateOne({ _id: userId }, { $set: { deletingAt: null } }).then(
          () => true,
          () => false,
        );
        if (unlocked) throw err;
      }
      // One line, no email or ID (the cause may contain either).
      console.error(`[account] deletion incomplete step=${name}`);
      throw new ApiError(500, 'Account deletion incomplete', 'ACCOUNT_DELETION_INCOMPLETE');
    }
  }
};
