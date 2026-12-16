// Stored messages in _id order, plus the user's own question while it waits for an answer.
export const initialAssistant = {
  load: 'idle',
  messages: [],
  hasOlder: false,
  pending: null,
  panel: null,
};

const byId = (a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

const merge = (current, incoming) => {
  const map = new Map(current.map((m) => [m._id, m]));
  for (const m of incoming) map.set(m._id, m);
  return [...map.values()].sort(byId);
};

// The stored question replaces the pending one, whichever arrives first.
const settle = (pending, messages) =>
  pending && messages.some((m) => m.clientId === pending.clientId) ? null : pending;

export const assistantReducer = (state, action) => {
  switch (action.type) {
    case 'loading':
      return { ...state, load: 'loading' };
    case 'loadFailed':
      return { ...state, load: 'error' };
    case 'loaded': {
      const messages = merge(state.messages, action.messages);
      return {
        ...state,
        load: 'ready',
        messages,
        hasOlder: action.hasOlder,
        pending: settle(state.pending, messages),
        panel: action.panel ?? state.panel,
      };
    }
    case 'older':
      return {
        ...state,
        messages: merge(state.messages, action.messages),
        hasOlder: action.hasOlder,
      };
    case 'incoming': {
      const messages = merge(state.messages, action.messages);
      return {
        ...state,
        messages,
        pending: settle(state.pending, messages),
        panel: action.panel ?? state.panel,
      };
    }
    case 'pending':
      return { ...state, pending: { clientId: action.clientId, text: action.text, at: action.at } };
    case 'failed':
      return state.pending?.clientId === action.clientId ? { ...state, pending: null } : state;
    case 'panel':
      return { ...state, panel: action.panel };
    default:
      return state;
  }
};

export const lastStoredId = (state) => state.messages.at(-1)?._id ?? null;
export const firstStoredId = (state) => state.messages[0]?._id ?? null;
