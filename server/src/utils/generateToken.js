import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// Pinned on both sign and verify, so a token can't pick its own algorithm.
export const JWT_ALGORITHM = 'HS256';

// `tv` is the user's tokenVersion when the token was issued; authenticate()
// rejects the token once the version moves on (password reset or change).
export const generateToken = (user) =>
  jwt.sign({ sub: user._id.toString(), tv: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.JWT_EXPIRES_IN,
  });
