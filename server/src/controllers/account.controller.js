import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateToken } from '../utils/generateToken.js';
import { hashPassword, checkPassword } from '../utils/password.js';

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
  if (!updated) throw new ApiError(401, 'User no longer exists', 'USER_NOT_FOUND');

  res.json({ token: generateToken(updated) });
});
