import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Trip from '../models/Trip.js';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { LIMITS, PLANS } from '../config/plans.js';
import { ApiError } from '../utils/ApiError.js';
import { planKeyOf } from '../utils/plan.js';
import { send } from './emailService.js';
import { memberViews } from './tripView.js';
import * as realtime from '../socket/realtime.js';
import { objectIdAt } from '../utils/objectIdAt.js';

const sameId = (a, b) => String(a) === String(b);
const objectId = (id) => new mongoose.Types.ObjectId(String(id));

const tripGone = () => new ApiError(404, 'Trip not found', 'TRIP_NOT_FOUND');
const memberGone = () => new ApiError(404, 'Member not found', 'MEMBER_NOT_FOUND');

const findInvitee = async (email) => {
  const user = await User.findOne({ email, deletingAt: null })
    .select('displayName email emailVerifiedAt accountType stripe')
    .lean();
  if (!user) throw new ApiError(404, 'No account with that email', 'INVITEE_NOT_FOUND');
  return user;
};

const checkInvitee = (invitee) => {
  const plan = planKeyOf(invitee);
  if (plan === 'partner') throw new ApiError(409, 'Partner accounts', 'INVITEE_PARTNER');
  if (!PLANS[plan].canBeMember)
    throw new ApiError(409, 'Invitee not verified', 'INVITEE_UNVERIFIED');
};

// A failed email never undoes the invite.
const notify = async ({ trip, owner, invitee, role }) => {
  try {
    const { sent } = await send({
      priority: 2,
      template: 'tripShared',
      to: invitee.email,
      data: {
        ownerName: owner.displayName,
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        role,
        link: `${env.CLIENT_ORIGINS[0]}/trips/${trip._id}`,
      },
    });
    return sent;
  } catch {
    return false;
  }
};

export const invite = async ({ ctx, email, role }) => {
  const { trip } = ctx;
  const invitee = await findInvitee(email);
  if (trip.members.some((m) => sameId(m.user, invitee._id))) {
    throw new ApiError(409, 'Already a member', 'ALREADY_MEMBER');
  }
  checkInvitee(invitee);

  const addedAt = new Date();
  // Earlier chat history is visible but not unread.
  const entry = { user: invitee._id, role, addedAt, seenAt: null, lastReadId: objectIdAt(addedAt) };
  const added = await Trip.updateOne(
    {
      _id: trip._id,
      'members.user': { $ne: invitee._id },
      [`members.${PLANS.plus.maxMembers - 1}`]: { $exists: false },
    },
    { $push: { members: entry }, $pull: { formerMembers: { user: invitee._id } } },
  );
  if (!added.modifiedCount) {
    const fresh = await Trip.findById(trip._id).select('members').lean();
    if (!fresh) throw tripGone();
    if (fresh.members.some((m) => sameId(m.user, invitee._id))) {
      throw new ApiError(409, 'Already a member', 'ALREADY_MEMBER');
    }
    throw new ApiError(409, 'Member limit reached', 'MEMBER_LIMIT');
  }

  const emailSent = await notify({ trip, owner: ctx.actor, invitee, role });
  const [member] = await memberViews([entry], { withEmails: true });
  return { member, emailSent };
};

export const changeRole = async ({ ctx, userId, role }) => {
  const updated = await Trip.findOneAndUpdate(
    { _id: ctx.trip._id, members: { $elemMatch: { user: userId, role: { $ne: 'owner' } } } },
    { $set: { 'members.$.role': role } },
    { new: true },
  )
    .select('members')
    .lean();
  if (!updated) throw memberGone();
  const entry = updated.members.find((m) => sameId(m.user, userId));
  const [member] = await memberViews([entry], { withEmails: true });
  return member;
};

// One update, so the member can't be dropped without their formerMembers entry.
const dropMember = async ({ tripId, userId, reason }) => {
  const user = await User.findById(userId).select('displayName').lean();
  const id = objectId(userId);
  const former = { user: id, name: user?.displayName ?? null, reason, at: new Date() };
  const others = (field) => ({ $filter: { input: field, cond: { $ne: ['$$this.user', id] } } });

  const res = await Trip.updateOne(
    { _id: tripId, members: { $elemMatch: { user: id, role: { $ne: 'owner' } } } },
    [
      {
        $set: {
          members: others('$members'),
          formerMembers: {
            $slice: [
              { $concatArrays: [others({ $ifNull: ['$formerMembers', []] }), [former]] },
              -LIMITS.formerMembersPerTrip,
            ],
          },
        },
      },
    ],
  );
  if (res.modifiedCount !== 1) return false;
  realtime.memberRemoved(tripId, userId);
  return true;
};

export const removeMember = async ({ ctx, userId }) => {
  if (!(await dropMember({ tripId: ctx.trip._id, userId, reason: 'removed' }))) throw memberGone();
};

export const leave = async ({ ctx }) => {
  if (!(await dropMember({ tripId: ctx.trip._id, userId: ctx.actor._id, reason: 'left' }))) {
    throw tripGone();
  }
};

const linkView = ({ token, createdAt }) => ({ token, createdAt });

// An existing link is returned, so two tabs get the same address.
export const createLink = async ({ ctx }) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const shareLink = {
      token: crypto.randomBytes(32).toString('base64url'),
      createdAt: new Date(),
    };
    const set = await Trip.updateOne(
      { _id: ctx.trip._id, shareLink: null },
      { $set: { shareLink } },
    );
    if (set.modifiedCount) return linkView(shareLink);
    const current = await Trip.findById(ctx.trip._id).select('shareLink').lean();
    if (!current) throw tripGone();
    if (current.shareLink) return linkView(current.shareLink);
    // Revoked in between: try once more.
  }
  throw new Error('Share link kept changing');
};

export const revokeLink = async ({ ctx }) => {
  const res = await Trip.updateOne({ _id: ctx.trip._id }, { $set: { shareLink: null } });
  if (!res.matchedCount) throw tripGone();
};
