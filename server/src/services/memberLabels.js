import User from '../models/User.js';

// The client builds each label from `status` and `name`; no text is sent.
// `labelOf(null)` is a deleted account.
export const labelResolver = async (trip, senderIds) => {
  const members = new Set(trip.members.map((m) => String(m.user)));
  const former = new Map((trip.formerMembers ?? []).map((f) => [String(f.user), f]));
  const current = [...new Set(senderIds.filter(Boolean).map(String))].filter((id) =>
    members.has(id),
  );
  const users = current.length
    ? await User.find({ _id: { $in: current } })
        .select('displayName')
        .lean()
    : [];
  const names = new Map(users.map((u) => [String(u._id), u.displayName ?? null]));

  return (senderId) => {
    if (!senderId) return { id: null, name: null, status: 'deleted' };
    const id = String(senderId);
    if (members.has(id)) return { id, name: names.get(id) ?? null, status: 'member' };
    const left = former.get(id);
    if (left) return { id, name: left.name ?? null, status: left.reason };
    return { id, name: null, status: 'unknown' };
  };
};
