import { env } from '../config/env.js';
import { LIMITS } from '../config/plans.js';
import { send } from './emailService.js';
import { issue, revokeOthers, discard } from '../utils/authTokens.js';

const HOUR = 60 * 60 * 1000;

export const emailErrorCode = (reason) =>
  reason === 'BUDGET' ? 'EMAIL_BUDGET_EXHAUSTED' : 'EMAIL_UNAVAILABLE';

export const sendVerificationEmail = async (user) => {
  const { token, tokenHash } = await issue(user._id, 'verify', LIMITS.verifyTokenHours * HOUR);
  let result;
  try {
    result = await send({
      priority: 1,
      template: 'verifyEmail',
      to: user.email,
      data: {
        name: user.displayName,
        link: `${env.CLIENT_ORIGINS[0]}/verify-email#token=${token}`,
      },
    });
  } catch (err) {
    await discard(tokenHash);
    throw err;
  }
  if (result.sent) await revokeOthers(user._id, 'verify', tokenHash);
  else await discard(tokenHash);
  return result;
};
