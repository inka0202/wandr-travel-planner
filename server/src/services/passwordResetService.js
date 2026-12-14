import { env } from '../config/env.js';
import { BURST, LIMITS } from '../config/plans.js';
import User from '../models/User.js';
import { MongoRateLimitStore } from '../middleware/rateLimitStore.js';
import { send } from './emailService.js';
import { issue, revokeOthers, discard } from '../utils/authTokens.js';

const MINUTE = 60 * 1000;

// Not an express middleware: the cap is silent, so the caller just stops. Keys are hashed
// by the store, so no user ID is stored in clear.
const accountCap = new MongoRateLimitStore('forgotPasswordAccount');
accountCap.init({ windowMs: BURST.forgotPasswordAccount.windowMs });

// Step name only: never the address or the token.
const logFailure = (step) => console.error('[auth]', JSON.stringify({ step }));

/**
 * Sends a reset link if the address belongs to an account that isn't being deleted and
 * hasn't reached its hourly cap. Never throws; the caller has already answered.
 * @param {string | null} email  normalized, or null when malformed
 */
export const requestReset = async (email) => {
  if (!email) return;
  let step = 'lookup';
  try {
    const user = await User.findOne({ email }).select('_id email deletingAt').lean();
    if (!user || user.deletingAt) return;

    step = 'accountCap';
    const { totalHits } = await accountCap.increment(`u:${user._id}`);
    if (totalHits > BURST.forgotPasswordAccount.limit) return;

    step = 'issue';
    const ttlMs = LIMITS.resetTokenMinutes * MINUTE;
    const { token, tokenHash } = await issue(user._id, 'reset', ttlMs);

    step = 'send';
    let result;
    try {
      result = await send({
        priority: 1,
        template: 'resetPassword',
        to: user.email,
        data: { link: `${env.CLIENT_ORIGINS[0]}/reset-password#token=${token}` },
      });
    } catch (err) {
      await discard(tokenHash);
      throw err;
    }

    // Older links stop working only once Brevo took the new email.
    step = result.sent ? 'revokeOthers' : 'discard';
    if (result.sent) await revokeOthers(user._id, 'reset', tokenHash);
    else await discard(tokenHash);
  } catch {
    logFailure(step);
  }
};

const running = new Set();

/** Runs requestReset after the current response has been sent. */
export const startReset = (email) => {
  const job = new Promise((resolve) => setImmediate(resolve)).then(() => requestReset(email));
  running.add(job);
  job.finally(() => running.delete(job));
};

/** Resolves once every started reset has finished. For tests. */
export const whenIdle = async () => {
  while (running.size) await Promise.all(running);
};
