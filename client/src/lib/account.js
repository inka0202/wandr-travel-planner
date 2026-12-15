import { MESSAGES, errorMessage } from './messages.js';

// Client-side only: the server doesn't refuse other requests before the terms are accepted.
export const showsTermsModal = (user, pathname) =>
  Boolean(user?.needsTerms) && pathname !== '/privacy';

// As the server saves it: trimmed, empty means no name.
export const normalizeDisplayName = (value) => (value ?? '').trim() || null;

export const displayNameChanged = (saved, typed) => normalizeDisplayName(typed) !== (saved ?? null);

// Shared trips don't exist yet, so M31a says 0 until sharing counts them.
const SHARED_TRIPS = 0;

// M31a first while Wandr Plus would be cancelled.
export const deleteTexts = (user, planKey) => {
  if (user.accountType === 'partner') return [MESSAGES.DELETE_TEXT_PARTNER];
  const text = [MESSAGES.DELETE_TEXT_USER];
  return planKey === 'plus' ? [MESSAGES.M31a(SHARED_TRIPS), ...text] : text;
};

/**
 * What the delete dialog does after DELETE /account.
 * @param {unknown} err  null on success
 * @returns {{ logout: true, notice: string } | { logout: false, message: string }}
 */
export const deleteOutcome = (err) => {
  if (!err) return { logout: true, notice: MESSAGES.ACCOUNT_DELETED };
  // No answer: it may have gone through, so the safe side is logging out.
  if (!err.response) return { logout: true, notice: MESSAGES.M43 };
  if (err.response.data?.error?.code === 'ACCOUNT_DELETION_INCOMPLETE') {
    return { logout: true, notice: MESSAGES.ACCOUNT_DELETION_INCOMPLETE };
  }
  // Wrong password, the limiter, or a failed first step: nothing was deleted.
  return { logout: false, message: errorMessage(err, { on: 'deleteAccount' }) };
};
