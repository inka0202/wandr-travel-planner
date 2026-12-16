import { labelResolver } from './memberLabels.js';

export const messageViews = async (messages, trip) => {
  const labelOf = await labelResolver(
    trip,
    messages.filter((m) => m.kind !== 'system').map((m) => m.sender),
  );
  return messages.map((m) => ({
    _id: String(m._id),
    kind: m.kind,
    text: m.text,
    createdAt: m.createdAt,
    clientId: m.clientId ?? null,
    sender: m.kind === 'system' ? null : labelOf(m.sender),
  }));
};
