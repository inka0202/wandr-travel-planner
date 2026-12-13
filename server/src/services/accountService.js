import Trip from '../models/Trip.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { revokeAllForUser } from '../utils/authTokens.js';
import { removeAllOwned } from './tripService.js';

// Architecture §9.5 for what exists today. Later features add their steps here (Stripe,
// placements, chat "Deleted user", ratings, folders). Every step can be repeated without harm,
// so scripts/finish-deletions.js can run the whole list again.
const STEPS = [
  // From here on authenticate() and login refuse the user. An earlier date is kept.
  [
    'lock',
    (id) => User.updateOne({ _id: id, deletingAt: null }, { $set: { deletingAt: new Date() } }),
  ],
  // Through tripService, so the trip cascades live in one place.
  ['ownedTrips', (id) => removeAllOwned(id)],
  // A membership change, not an access decision (§13.3). Not added to formerMembers.
  [
    'sharedTrips',
    (id) =>
      Trip.updateMany(
        { 'members.user': id, owner: { $ne: id } },
        { $pull: { members: { user: id } } },
      ),
  ],
  ['authTokens', (id) => revokeAllForUser(id)],
  ['user', (id) => User.deleteOne({ _id: id })],
];

const LOCK = STEPS[0][0];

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
 */
export const deleteAccount = async (userId) => {
  for (const [name, step] of STEPS) {
    try {
      await twice(() => step(userId));
    } catch (err) {
      if (name === LOCK) throw err;
      // One line, no email or ID (the cause may contain either).
      console.error(`[account] deletion incomplete step=${name}`);
      throw new ApiError(500, 'Account deletion incomplete', 'ACCOUNT_DELETION_INCOMPLETE');
    }
  }
};
