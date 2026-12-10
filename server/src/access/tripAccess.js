import Trip from '../models/Trip.js';
import User from '../models/User.js';
import { planKeyOf } from '../utils/plan.js';
import { PLANS } from '../config/plans.js';

const sameId = (a, b) => String(a) === String(b);

// Free owners keep their oldest trips editable: the first N per bucket.
const isInFreeEditableSet = async (trip) => {
  const isAi = trip.origin === 'ai';
  const oldest = await Trip.find({
    owner: trip.owner,
    origin: isAi ? 'ai' : { $in: ['manual', 'copy'] },
  })
    .sort({ createdAt: 1, _id: 1 })
    .limit(isAi ? PLANS.free.trips.ai : PLANS.free.trips.manual)
    .select('_id')
    .lean();
  return oldest.some((t) => sameId(t._id, trip._id));
};

const buildContext = async (trip, user, nonMemberRole) => {
  const member = user && trip.members.find((m) => sameId(m.user, user._id));
  const actorPlan = planKeyOf(user);
  const ownerIsActor = user && sameId(trip.owner, user._id);
  const owner = ownerIsActor
    ? user
    : await User.findById(trip.owner).select('emailVerifiedAt accountType stripe').lean();
  const ownerPlan = planKeyOf(owner);

  let editable;
  return {
    trip,
    role: member?.role ?? nonMemberRole,
    actor: user,
    actorPlan,
    ownerPlan,
    ownerTripEditable: () => {
      editable ??= ownerPlan === 'plus' ? Promise.resolve(true) : isInFreeEditableSet(trip);
      return editable;
    },
  };
};

const noAccess = (user) => ({
  trip: null,
  role: 'none',
  actor: user,
  actorPlan: planKeyOf(user),
  ownerPlan: null,
  ownerTripEditable: async () => false,
});

// Scoped to membership, so a non-member never gets the trip, whatever can() says.
export const loadTripAccess = async ({ tripId, user }) => {
  const trip = await Trip.findOne({ _id: tripId, 'members.user': user._id });
  return trip ? buildContext(trip, user, 'none') : noAccess(user);
};

export const loadTripByShareToken = async ({ token, user }) => {
  if (typeof token !== 'string' || !token) return noAccess(user);
  const trip = await Trip.findOne({ 'shareLink.token': token });
  return trip ? buildContext(trip, user, 'link') : noAccess(user);
};
