import { ApiError } from '../utils/ApiError.js';
import { PLANS } from '../config/plans.js';

const ALLOW = Object.freeze({ ok: true });
const deny = (status, code) => Object.freeze({ ok: false, status, code });
const NOT_FOUND = deny(404, 'TRIP_NOT_FOUND');
const NOT_OWNER = deny(403, 'NOT_TRIP_OWNER');

const isMember = (c) => ['owner', 'editor', 'viewer'].includes(c.role);
const ownerHasPlus = (c) => c.ownerPlan === 'plus';

const ownerOnly = (c) => {
  if (c.role === 'owner') return ALLOW;
  return isMember(c) ? NOT_OWNER : NOT_FOUND;
};

const anyMember = (c) => (isMember(c) ? ALLOW : NOT_FOUND);

const memberWith = (allowed) => (c) => {
  if (!isMember(c)) return NOT_FOUND;
  return allowed(c) ? ALLOW : deny(403, 'PLUS_REQUIRED');
};

const edit = async (c) => {
  if (c.role === 'owner') {
    return (await c.ownerTripEditable()) ? ALLOW : deny(403, 'TRIP_OVER_FREE_LIMIT');
  }
  if (c.role === 'editor') return ownerHasPlus(c) ? ALLOW : deny(403, 'TRIP_FROZEN');
  if (c.role === 'viewer') return deny(403, 'TRIP_VIEWER_READ_ONLY');
  return NOT_FOUND;
};

const CHECKS = {
  view: anyMember,
  edit,
  delete: ownerOnly,
  share: (c) => {
    if (c.role !== 'owner') return ownerOnly(c);
    if (ownerHasPlus(c)) return ALLOW;
    const shared = c.trip.members.length > 1 || Boolean(c.trip.shareLink);
    return deny(403, shared ? 'SHARING_FROZEN' : 'PLUS_REQUIRED');
  },
  removeMember: ownerOnly,
  revokeLink: ownerOnly,
  leave: (c) => {
    if (c.role === 'owner') return deny(403, 'OWNER_CANNOT_LEAVE');
    return anyMember(c);
  },
  readChat: anyMember,
  readAI: anyMember,
  sendChat: (c) => {
    if (!isMember(c)) return NOT_FOUND;
    return ownerHasPlus(c) ? ALLOW : deny(403, 'CHAT_READ_ONLY');
  },
  sendAI: async (c) => {
    if (!isMember(c)) return NOT_FOUND;
    const scope = PLANS[c.actorPlan].aiScope;
    if (c.role === 'viewer' || (c.role === 'editor' && scope !== 'aiTrips')) {
      return deny(403, 'AI_EDITORS_WITH_PLUS_ONLY');
    }
    const canEdit = await edit(c);
    if (!canEdit.ok) return canEdit;
    if (c.trip.origin === 'ai' && (scope === 'aiTrips' || scope === 'ownAiTrip')) return ALLOW;
    return deny(403, scope === 'aiTrips' ? 'AI_TRIP_REQUIRED' : 'AI_FREE_SCOPE');
  },
  // The Free AI slot is taken atomically by tripService.makeAi, not checked here.
  makeAi: async (c) => {
    if (c.role !== 'owner') return ownerOnly(c);
    if (c.trip.origin === 'ai') return deny(403, 'ALREADY_AI_TRIP');
    return edit(c);
  },
  copy: (c) => {
    if (isMember(c)) return deny(403, 'COPY_NOT_ALLOWED');
    if (c.role !== 'link' || !c.actor) return NOT_FOUND;
    if (c.actorPlan === 'partner') return deny(403, 'PARTNER_NO_TRIPS');
    if (!PLANS[c.actorPlan].canCopy) return deny(403, 'EMAIL_NOT_VERIFIED');
    return ALLOW;
  },
  toggleAlerts: (c) => {
    if (c.role !== 'owner') return ownerOnly(c);
    return ownerHasPlus(c) ? ALLOW : deny(403, 'PLUS_REQUIRED');
  },
  fileInFolder: memberWith((c) => PLANS[c.actorPlan].folders),
  compare: memberWith((c) => PLANS[c.actorPlan].compare !== null),
};

export const ACTIONS = Object.freeze(Object.keys(CHECKS));

export const can = async (ctx, action) => {
  const check = CHECKS[action];
  if (!check) throw new Error(`Unknown trip action: ${action}`);
  return check(ctx);
};

// What the trip page may offer this user; the server still checks every action.
export const accessSummary = async (ctx) => {
  const [edit, del, share, leave] = await Promise.all(
    ['edit', 'delete', 'share', 'leave'].map((action) => can(ctx, action)),
  );
  return {
    role: ctx.role,
    canEdit: edit.ok,
    editDeniedCode: edit.ok ? null : edit.code,
    canDelete: del.ok,
    canShare: share.ok,
    // Non-owners are never offered Share, so only the owner gets a code.
    shareDeniedCode: share.ok || ctx.role !== 'owner' ? null : share.code,
    canLeave: leave.ok,
  };
};

export const assertCan = async (ctx, action) => {
  const result = await can(ctx, action);
  if (!result.ok) throw new ApiError(result.status, `Trip action denied: ${action}`, result.code);
};
