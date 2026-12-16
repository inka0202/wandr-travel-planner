// Stored messages in _id order (the same for everyone), then own messages not yet stored.

export const initialChat = {
  messages: [],
  pending: [],
  hasOlder: false,
  hasNewer: false,
};

const byId = (a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

const merge = (current, incoming) => {
  const map = new Map(current.map((m) => [m._id, m]));
  for (const m of incoming) map.set(m._id, m);
  return [...map.values()].sort(byId);
};

// A stored copy of an own message replaces its pending one, whichever arrives first.
const withoutStored = (pending, messages) => {
  const stored = new Set(messages.map((m) => m.clientId).filter(Boolean));
  return pending.filter((p) => !stored.has(p.clientId));
};

const setPending = (state, clientId, status) => ({
  ...state,
  pending: state.pending.map((p) => (p.clientId === clientId ? { ...p, status } : p)),
});

export const chatReducer = (state, action) => {
  switch (action.type) {
    case 'loaded': {
      const messages = [...action.messages].sort(byId);
      return {
        ...state,
        messages,
        pending: withoutStored(state.pending, messages),
        hasOlder: action.hasOlder,
        hasNewer: action.hasNewer,
      };
    }
    case 'older':
      return {
        ...state,
        messages: merge(state.messages, action.messages),
        hasOlder: action.hasMore,
      };
    case 'newer': {
      const messages = merge(state.messages, action.messages);
      return {
        ...state,
        messages,
        pending: withoutStored(state.pending, messages),
        hasNewer: action.hasMore,
      };
    }
    case 'incoming': {
      // Opened in the middle of the history: newer pages bring it in order instead.
      if (state.hasNewer) return state;
      const messages = merge(state.messages, [action.message]);
      return { ...state, messages, pending: withoutStored(state.pending, messages) };
    }
    case 'pending':
      return {
        ...state,
        pending: [
          ...state.pending,
          {
            clientId: action.clientId,
            text: action.text,
            createdAt: action.createdAt,
            status: 'sending',
          },
        ],
      };
    case 'acked': {
      const messages = merge(state.messages, [action.message]);
      return {
        ...state,
        messages,
        pending: state.pending.filter((p) => p.clientId !== action.clientId),
      };
    }
    case 'dropped':
      return { ...state, pending: state.pending.filter((p) => p.clientId !== action.clientId) };
    case 'failed':
      return setPending(state, action.clientId, 'failed');
    case 'retry':
      return setPending(state, action.clientId, 'sending');
    default:
      return state;
  }
};

export const lastStoredId = (state) => state.messages.at(-1)?._id ?? null;
