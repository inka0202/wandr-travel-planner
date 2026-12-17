import User from '../models/User.js';

// Never send the raw trip: member emails and the link token are for the owner only.

const HIDDEN = ['__v', 'user', 'owner', 'members', 'formerMembers', 'shareLink', 'alerts'];

const sameId = (a, b) => String(a) === String(b);

const plain = (trip) => (typeof trip.toObject === 'function' ? trip.toObject() : { ...trip });

const without = (obj, keys) => {
  const copy = { ...obj };
  for (const key of keys) delete copy[key];
  return copy;
};

const usersById = async (ids, fields) => {
  const users = await User.find({ _id: { $in: ids } })
    .select(fields)
    .lean();
  return new Map(users.map((u) => [String(u._id), u]));
};

// Owner first, then by the date added.
const byRole = (a, b) =>
  (b.role === 'owner') - (a.role === 'owner') || new Date(a.addedAt) - new Date(b.addedAt);

export const memberViews = async (members, { withEmails }) => {
  const users = await usersById(
    members.map((m) => m.user),
    withEmails ? 'displayName email' : 'displayName',
  );
  return [...members].sort(byRole).map((m) => {
    const u = users.get(String(m.user));
    return {
      userId: String(m.user),
      name: u?.displayName ?? null,
      role: m.role,
      addedAt: m.addedAt,
      ...(withEmails && { email: u?.email ?? null }),
    };
  });
};

export const tripDetails = async (trip, role) => {
  const raw = plain(trip);
  const isOwner = role === 'owner';
  const members = await memberViews(raw.members ?? [], { withEmails: isOwner });
  const owner = members.find((m) => m.role === 'owner');
  return {
    ...without(raw, HIDDEN),
    members,
    ownerName: owner?.name ?? null,
    ...(isOwner && {
      link: raw.shareLink
        ? { token: raw.shareLink.token, createdAt: raw.shareLink.createdAt }
        : null,
    }),
  };
};

// A folder that no longer exists (a move raced its deletion) reads as Unsorted.
const folderOf = (me, folderIds) =>
  me?.folder && folderIds.has(String(me.folder)) ? String(me.folder) : null;

export const tripSummaries = async (trips, userId, { folderIds = null } = {}) => {
  const mine = (t) => t.members.find((m) => sameId(m.user, userId));
  const sharedOwners = trips.filter((t) => mine(t)?.role !== 'owner').map((t) => t.owner);
  const owners = await usersById(sharedOwners, 'displayName');
  return trips.map((t) => {
    const me = mine(t);
    const role = me?.role;
    return {
      ...without(t, HIDDEN),
      role,
      isNew: me ? me.seenAt == null : false,
      memberCount: t.members.length,
      ...(folderIds && { folderId: folderOf(me, folderIds) }),
      ...(role !== 'owner' && { ownerName: owners.get(String(t.owner))?.displayName ?? null }),
    };
  });
};

const ratingsOf = (attractions, totals) => {
  let sum = 0;
  let count = 0;
  let ratedPlaces = 0;
  for (const { xid } of attractions) {
    const t = totals.get(xid);
    if (!t) continue;
    sum += t.sum;
    count += t.count;
    ratedPlaces += 1;
  }
  return { sum, count, ratedPlaces };
};

// Gone trips keep their place in the order.
export const comparisonViews = async (entries, totals) => {
  const shared = entries.filter((e) => e.trip && e.role !== 'owner');
  const owners = await usersById(
    shared.map((e) => e.trip.owner),
    'displayName',
  );
  return entries.map(({ id, trip, role }) => {
    if (!trip) return { _id: id, gone: true };
    const attractions = trip.savedAttractions ?? [];
    const { name, country, latitude, longitude, timezone } = trip.destination;
    return {
      _id: String(trip._id),
      title: trip.title,
      destination: { name, country, latitude, longitude, timezone },
      startDate: trip.startDate,
      endDate: trip.endDate,
      role,
      ...(role !== 'owner' && {
        ownerName: owners.get(String(trip.owner))?.displayName ?? null,
      }),
      attractionCount: attractions.length,
      ratings: ratingsOf(attractions, totals),
    };
  });
};
