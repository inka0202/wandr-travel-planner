// The only user fields sent to the client (register, login, /me, PATCH /account).
export const publicUser = (user) => ({
  _id: user._id,
  email: user.email,
  displayName: user.displayName ?? null,
  organisationName: user.organisationName ?? null,
  accountType: user.accountType,
  emailVerified: Boolean(user.emailVerifiedAt),
  isAdmin: user.isAdmin,
  needsTerms: !user.termsAcceptedAt,
});
