import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateToken } from '../utils/generateToken.js';
import { hashPassword, checkPassword } from '../utils/password.js';
import { publicUser } from '../utils/publicUser.js';
import * as accountService from '../services/accountService.js';

const userGone = () => new ApiError(401, 'User no longer exists', 'USER_NOT_FOUND');

// Explicit pick: only displayName, organisationName and termsAccepted are read from the body.
// Two tabs saving different names: the last save wins (no version for one field).
export const updateAccount = asyncHandler(async (req, res) => {
  const { _id } = req.user;

  if (Object.hasOwn(req.body, 'displayName')) {
    await User.updateOne(
      { _id, deletingAt: null },
      { $set: { displayName: req.body.displayName } },
      { runValidators: true },
    );
  }
  // The validator lets it through only for Partners.
  if (Object.hasOwn(req.body, 'organisationName')) {
    await User.updateOne(
      { _id, deletingAt: null },
      { $set: { organisationName: req.body.organisationName } },
      { runValidators: true },
    );
  }
  // Set once: a second `true` matches nothing and keeps the first date.
  if (req.body.termsAccepted === true) {
    await User.updateOne(
      { _id, deletingAt: null, termsAcceptedAt: null },
      { $set: { termsAcceptedAt: new Date() } },
    );
  }

  const user = await User.findOne({ _id, deletingAt: null }).lean();
  if (!user) throw userGone();
  res.json({ user: publicUser(user) });
});

// Logs out every other session (tokenVersion + 1) and returns a new token for this one.
// The new password may equal the current one: that is the "log out everywhere" route.
export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const stored = await User.findById(req.user._id).select('+passwordHash').lean();
  // 400, never 401: a 401 would log the user out. Counted by the login limiter.
  if (!(await checkPassword(currentPassword, stored?.passwordHash ?? null))) {
    throw new ApiError(400, 'Current password is wrong', 'WRONG_PASSWORD');
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await User.findOneAndUpdate(
    { _id: req.user._id, deletingAt: null },
    { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
    { new: true },
  );
  if (!updated) throw userGone();

  res.json({ token: generateToken(updated) });
});

// Architecture §9.5. The password is asked again, so a forgotten open session can't delete.
export const deleteAccount = asyncHandler(async (req, res) => {
  const stored = await User.findById(req.user._id).select('+passwordHash').lean();
  // 400, never 401: a 401 would log the user out. Counted by the login limiter.
  if (!(await checkPassword(req.body.password, stored?.passwordHash ?? null))) {
    throw new ApiError(400, 'Password is wrong', 'WRONG_PASSWORD');
  }
  await accountService.deleteAccount(req.user._id);
  res.json({});
});
