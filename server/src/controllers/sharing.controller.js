import { asyncHandler } from '../utils/asyncHandler.js';
import * as sharingService from '../services/sharingService.js';

export const inviteMember = asyncHandler(async (req, res) => {
  const result = await sharingService.invite({
    ctx: req.tripCtx,
    email: req.body.email,
    role: req.body.role,
  });
  res.status(201).json(result);
});

export const changeRole = asyncHandler(async (req, res) => {
  const member = await sharingService.changeRole({
    ctx: req.tripCtx,
    userId: req.params.userId,
    role: req.body.role,
  });
  res.json({ member });
});

export const removeMember = asyncHandler(async (req, res) => {
  await sharingService.removeMember({ ctx: req.tripCtx, userId: req.params.userId });
  res.status(204).end();
});

export const leaveTrip = asyncHandler(async (req, res) => {
  await sharingService.leave({ ctx: req.tripCtx });
  res.status(204).end();
});

export const createLink = asyncHandler(async (req, res) => {
  res.json({ link: await sharingService.createLink({ ctx: req.tripCtx }) });
});

export const revokeLink = asyncHandler(async (req, res) => {
  await sharingService.revokeLink({ ctx: req.tripCtx });
  res.status(204).end();
});
