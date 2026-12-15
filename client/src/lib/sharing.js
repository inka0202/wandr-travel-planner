import { EMAIL_RE } from './email.js';
import { MESSAGES as M } from './messages.js';

const EMAIL_MAX = 254;

/**
 * What the sharing panel shows the owner.
 * @param {{ canShare: boolean, shareDeniedCode: string | null } | undefined} access
 * @returns {'open' | 'frozen' | 'upgrade'}
 */
export const panelState = (access) => {
  if (access?.canShare) return 'open';
  return access?.shareDeniedCode === 'SHARING_FROZEN' ? 'frozen' : 'upgrade';
};

// M57 or null; the server normalizes the rest.
export const inviteError = (email) => {
  const value = (email ?? '').trim();
  return value && value.length <= EMAIL_MAX && EMAIL_RE.test(value) ? null : M.M57;
};

export const memberName = (member) => member.name || M.OWNER_NO_NAME;

export const roleLabel = (role) =>
  ({ owner: M.ROLE_OWNER, editor: M.ROLE_EDITOR, viewer: M.ROLE_VIEWER })[role] ?? '';

export const shareUrl = (origin, token) => `${origin}/shared/${encodeURIComponent(token)}`;

// The trip list sends memberCount; a single trip sends its members.
export const memberCount = (trip) => trip.memberCount ?? trip.members?.length ?? 1;
