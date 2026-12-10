# Account settings

**Status:** draft
**Priority:** high
**Risk level:** full
**Uses shared modules:** tripService, `can()` (access module), emailService (via resend)

## 1. Goal

One page where users manage their account: name, email confirmation, password and deleting the
account. It also asks existing users to confirm the 18+ / Privacy Policy terms once.

## 2. Use cases

Brief 3.2 ("Change password and delete account options on a new account settings page");
architecture §9.4 (existing users and the terms), §9.5 (account deletion), part 1 §6.9;
requirements NFR-G4; audit §8 Group 5 ("replace the ProfilePage stub").

## 3. Acceptance criteria

**The page**

- [ ] `/account` replaces the `/profile` stub (`/profile` redirects there). The navbar links to it.
- [ ] It shows the email (read-only), the display name, the email status, the change-password form
      and "Delete account".

**Display name**

- [ ] Can be set, changed or cleared (0–60 characters) with `PATCH /account { displayName }`.
      Saved names show in the navbar at once.

**Email status**

- [ ] Verified: **New** "Email confirmed". Unverified: **New** "Not confirmed yet" with **Resend
      verification email** (email verification spec).

**Change password**

- [ ] As in the password reset spec.

**Terms for existing users**

- [ ] A user with `needsTerms: true` (`termsAcceptedAt` null, MVP accounts) sees the blocking
      **"Before you continue"** modal (part 1 §6.9) on every page until they accept. **Continue**
      is active only once the checkbox is ticked and saves it (`PATCH /account { termsAccepted:
      true }`); **Log out** is the only other way out.

**Delete account**

- [ ] Needs the password. The confirmation says what will happen before anything is deleted.
- [ ] Deleting follows §9.5 for what exists today: set `deletingAt` (logs the user out everywhere
      at once), delete the trips the user owns, remove the user from trips shared with them, delete
      their auth tokens, then the user. Each step can be repeated, so a failed deletion can be
      retried.
- [ ] Afterwards the client logs out and shows **New** "Your account has been deleted."
- [ ] The Stripe, placement, chat, rating and folder steps of §9.5 are added by those features.

## 4. Edge cases and errors

- Wrong password on delete → `WRONG_PASSWORD`, counted by the login limiter.
- A deletion that fails halfway: the user stays logged out (`deletingAt` is set) and the request
  can be repeated; nothing is left half-shared.
- Display name with only spaces → saved as no name (null).
- Terms modal: the page behind it can't be used; reloading shows it again; a 401 logs out as
  usual.
- New users never see the modal (they tick the box at registration).
- Mobile: the page is one column; the delete confirmation is a full-width dialog.

## 5. Interface and copy

**`/account`:** title **New** "Account"; sections **New** "Profile" (Email, Display name —
**Save**), "Password" (change form), "Delete account" (button **Delete account**).

- Saved name **New:** "Saved."
- Delete confirmation **New:** "Delete your account? Your trips and everything in them will be
  deleted. This can't be undone." — field Password — buttons **Delete my account** / **Cancel**
  (later, when Plus and placements exist, M31a and M31b replace this text where they apply)
- After deleting **New:** "Your account has been deleted."
- Terms modal: part 1 §6.9, word for word.

## 6. Out of scope

- Changing the email address.
- Billing and Plus management (Stripe feature).
- Data export.

## 7. Technical plan

- **Routes** (`routes/account.routes.js`, `trips` limiter, `verifyJWT`): `PATCH /account {
  displayName?, termsAccepted? }`; `POST /account/password` (password reset spec); `DELETE /account
  { password }`.
- **`services/accountService.js#deleteAccount(user)`**: the §9.5 steps that exist today, each
  idempotent. It may use the Trip model (allowed by the architecture rules; the Trip guard test
  gets `services/accountService.js` added to its list).
- `/me` already returns `needsTerms`.
- **Client:** `AccountPage` (replaces `ProfilePage`), `TermsModal` in the root layout, navbar link,
  `AuthContext.updateUser()`.
- All texts in part 1 §6 and `messages.js`.

## 8. How to test

- Server: display name set / cleared / too long; `termsAccepted: true` sets `termsAcceptedAt`
  once, `false` is rejected; delete with a wrong password (counted) and the right one; after
  deleting: the user's JWT is rejected, owned trips are gone, the user is no longer a member of
  shared trips, auth tokens are gone; a repeated delete after a simulated failure finishes the job.
- Client: the modal blocks until ticked; messages map.
- By hand: an MVP account (migrated) sees the modal once; a fresh account doesn't.

## 9. Progress log

- 2026-12-10: draft spec.
