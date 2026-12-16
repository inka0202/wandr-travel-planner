import { labelResolver } from './memberLabels.js';

export const aiMessageViews = async (messages, trip) => {
  const questions = messages.filter((m) => m.role === 'user');
  const labelOf = await labelResolver(
    trip,
    questions.map((m) => m.author),
  );
  return messages.map((m) => ({
    _id: String(m._id),
    role: m.role,
    text: m.text,
    createdAt: m.createdAt,
    clientId: m.role === 'user' ? (m.clientId ?? null) : null,
    author: m.role === 'user' ? labelOf(m.author) : null,
    suggestions: m.role === 'assistant' ? (m.suggestions ?? []) : undefined,
  }));
};
