// past_due keeps Plus while Stripe retries the payment.
export const PLUS_STATUSES = new Set(['active', 'trialing', 'past_due']);

export const planKeyOf = (user) => {
  if (!user) return 'guest';
  if (!user.emailVerifiedAt) return 'unverified';
  if (user.accountType === 'partner') return 'partner';
  if (PLUS_STATUSES.has(user.stripe?.status)) return 'plus';
  return 'free';
};
