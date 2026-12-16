import User from '../models/User.js';

// The client builds each label from `status` and `name`; no text is sent.

const senderOf = (message, { members, former, names }) => {
  if (message.kind === 'system') return null;
  if (!message.sender) return { id: null, name: null, status: 'deleted' };
  const id = String(message.sender);
  if (members.has(id)) return { id, name: names.get(id) ?? null, status: 'member' };
  const left = former.get(id);
  if (left) return { id, name: left.name ?? null, status: left.reason };
  return { id, name: null, status: 'unknown' };
};

export const messageViews = async (messages, trip) => {
  const members = new Set(trip.members.map((m) => String(m.user)));
  const former = new Map((trip.formerMembers ?? []).map((f) => [String(f.user), f]));
  const senders = [...new Set(messages.map((m) => m.sender && String(m.sender)))].filter((id) =>
    members.has(id),
  );
  const users = senders.length
    ? await User.find({ _id: { $in: senders } })
        .select('displayName')
        .lean()
    : [];
  const names = new Map(users.map((u) => [String(u._id), u.displayName ?? null]));

  return messages.map((m) => ({
    _id: String(m._id),
    kind: m.kind,
    text: m.text,
    createdAt: m.createdAt,
    clientId: m.clientId ?? null,
    sender: senderOf(m, { members, former, names }),
  }));
};
