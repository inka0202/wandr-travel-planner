import { MESSAGES } from './messages.js';

// Consecutive messages from one sender within this gap share one name.
const GROUP_GAP_MS = 5 * 60 * 1000;

// Trimmed UTF-16 length, the same count as the server.
export const countChars = (text) => text.trim().length;

export const inputState = (text, { maxChars, counterFrom }) => {
  const count = countChars(text);
  return {
    count,
    showCounter: count >= counterFrom,
    tooLong: count > maxChars,
    canSend: count > 0 && count <= maxChars,
  };
};

export const unreadLabel = (n, max) => (n > max ? MESSAGES.UNREAD_OVER_MAX(max) : String(n));

export const senderLabel = (sender) => {
  const name = sender?.name || MESSAGES.OWNER_NO_NAME;
  switch (sender?.status) {
    case 'member':
      return name;
    case 'removed':
      return MESSAGES.CHAT_REMOVED(name);
    case 'left':
      return MESSAGES.CHAT_LEFT(name);
    case 'deleted':
      return MESSAGES.CHAT_DELETED_USER;
    default:
      return MESSAGES.OWNER_NO_NAME;
  }
};

const localDay = (date) => {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

export const sameDay = (a, b) => localDay(a) === localDay(b);

// In the device's own time zone, not Warsaw's.
export const daySeparator = (date, now = new Date()) => {
  const d = new Date(date);
  if (sameDay(d, now)) return MESSAGES.CHAT_TODAY;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return MESSAGES.CHAT_YESTERDAY;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
};

export const timeLabel = (date) =>
  new Date(date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const senderKey = (message) => (message.kind === 'user' ? (message.sender?.id ?? null) : null);

const continues = (prev, message) =>
  prev &&
  message.kind === 'user' &&
  prev.kind === 'user' &&
  senderKey(prev) !== null &&
  senderKey(prev) === senderKey(message) &&
  sameDay(prev.createdAt, message.createdAt) &&
  new Date(message.createdAt) - new Date(prev.createdAt) < GROUP_GAP_MS;

// Day separators, the "New messages" divider and messages; a group shows its sender's name once.
export const buildRows = (messages, { myId, firstUnreadId = null, now = new Date() }) => {
  const rows = [];
  let prev = null;
  for (const message of messages) {
    if (!prev || !sameDay(prev.createdAt, message.createdAt)) {
      rows.push({
        type: 'day',
        key: `day-${localDay(message.createdAt)}`,
        label: daySeparator(message.createdAt, now),
      });
      prev = null;
    }
    const isDivider = firstUnreadId !== null && message._id === firstUnreadId;
    if (isDivider) rows.push({ type: 'divider', key: 'divider' });
    const own = message.kind === 'user' && message.sender?.id === myId;
    rows.push({
      type: 'message',
      key: message._id ?? message.clientId,
      message,
      own,
      showName: message.kind === 'user' && !own && (isDivider || !continues(prev, message)),
    });
    prev = message;
  }
  return rows;
};
