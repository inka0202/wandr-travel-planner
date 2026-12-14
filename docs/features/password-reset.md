# Password reset and change

**Status:** in progress
**Priority:** high
**Risk level:** full
**Uses shared modules:** emailService, rate-limit store (reuses `AuthToken` and `utils/authTokens.js`
from email verification)

## 1. Goal

Let people back into their account when they forget the password, and let them change it when
they know it. Neither flow may reveal who has an account (NFR-S6). Both log out every other
session, so a changed password also locks out anyone who had it.

## 2. Use cases

- Brief 3.2.
- UC-1 E3 ("Forgot password"). The login error keeps the app's wording, "Invalid email or
  password." (part 1 §6.10), instead of UC-1 E3's "Wrong email or password".
- Requirements NFR-S2, NFR-S5, NFR-S6, NFR-A3, NFR-A5.
- Architecture §5 (priority 1, M41 for everyone), §12 (`forgotPassword`, `login`), §16.1–§16.3,
  §21.
- Audit §8 Group 5: login timing for unknown emails; forgot password answering the same way and in
  the same time. (LoginPage showing "Invalid email or password" for server errors was fixed by
  `chore/client-messages`.)

## 3. Acceptance criteria

**Forgot password**

- [ ] The Login page has a **Forgot password?** link under the password field. It opens
      `/forgot-password` with the email already typed on the login page prefilled. The email is
      passed in router state, never in the URL.
- [ ] `POST /auth/forgot-password` always answers **the same, in about the same time**, whether the
      email exists or not.
- [ ] Looking up the account, issuing the token and sending the email all happen **after** the
      response is sent, so a known address costs the request no extra time.
- [ ] If the address belongs to an account, that inbox gets a reset link valid for **30 minutes,
      single use**. Older reset links stop working once the new email is accepted by Brevo; if
      sending fails, the older links keep working.
- [ ] Any account type can reset: user, Partner, unverified, admin. An account being deleted gets
      nothing, with the same answer.
- [ ] If the priority-1 email budget is used up, **everyone** gets M41. This is checked **before**
      looking up the email, so the answer still reveals nothing (NFR-S6).
- [ ] **Per IP:** 5 requests an hour (§12). Over → 429 `RATE_LIMITED` with its own message (§5).
- [ ] **Per account:** at most 3 reset emails an hour (decided 2026-12-11). Further requests get
      the normal answer and send nothing. This stops someone with many IPs from flooding one inbox
      or using up the shared email budget.
- [ ] A logged-in user can open `/forgot-password` too. There is no redirect.

**Reset**

- [ ] The link is `<client address>/reset-password#token=…`, where the client address is
      `CLIENT_ORIGIN`.
- [ ] Opening the link never uses the token. The page removes the token from the address bar,
      asks for the new password twice, and sends the token only on **Set new password**.
- [ ] Client checks before sending: both fields filled, 8–128 characters, both the same.
- [ ] A valid token saves the new bcrypt hash and **logs out every session**, this device included
      (`tokenVersion + 1`). It deletes the user's other reset tokens; verification tokens are left
      alone. The user is sent to the login page with a notice.
- [ ] A reset doesn't confirm the email (decided 2026-12-11). An unverified user stays unverified
      and still sees the banner after logging in.
- [ ] Expired, used, unknown, malformed or verify-purpose token → 400 `TOKEN_INVALID`.
- [ ] The new password may be the same as the old one (there's no password history).

**Change password** (logged in, on the account page)

- [ ] Fields: current password, new password, repeat new password. The new one must be 8–128
      characters, as at registration.
- [ ] A wrong current password → 400 `WRONG_PASSWORD`. It counts towards the `login` limiter
      (10 failed in 15 min per IP, shared with failed logins and wrong passwords on account
      deletion). When blocked → 429 `RATE_LIMITED` (§5). Never 401, which would log the user out.
- [ ] Success saves the hash and logs out **every other** session (`tokenVersion + 1`). The
      response carries a new token for this session, which `AuthContext` stores. The fields are
      cleared and the success message shows.
- [ ] Other tabs on the same device keep working, because they share the stored token. Other
      devices are logged out on their next request.
- [ ] The new password may equal the current one. It still logs out other devices, which is the
      "log out everywhere" route (§6).
- [ ] Any logged-in account type can change its password, unverified included.

**Login hardening**

- [ ] Login for an unknown email, or for an account being deleted, does a dummy bcrypt compare. It
      takes as long as a wrong password and gets the same "Invalid email or password."
- [ ] The Login page keeps showing M43 for 5xx and timeouts (done in `chore/client-messages`;
      covered by its tests).

## 4. Edge cases and errors

**Forgot password**

- Unknown email, malformed email (when the client check is bypassed) or an account being deleted
  → the same "check your inbox" answer.
- Brevo fails after the answer was sent → nothing can be shown (the answer is already gone). It is
  logged as `[email]`, and the user can try again.
- Email budget runs out between the `hasRoom` check and the send → nothing is sent, and the user
  saw the normal answer. Accepted: rare, and they can try again after midnight.
- The per-account cap is reached → the normal answer and no email, so an attacker learns nothing
  from it.
- The user requests twice in a minute → two emails; only the newest link works. The copy says the
  link is valid for 30 minutes but doesn't promise that the first one still works.

**Reset**

- Two reset tabs → the first **Set new password** wins; the second gets `TOKEN_INVALID`.
- Reset while logged in on this device → this device is logged out too and goes to login.
- Reset on a phone while a laptop is logged in → the laptop's next request gets 401 and logs out
  as usual. With chat, the socket is refused at its next event (architecture §18).
- Passwords don't match (client) → **New:** "The passwords don't match."
- New password too short or too long → the existing field hints ("At least 8 characters",
  "Maximum 128 characters").
- The link has passed through Brevo's click redirect → the `#token` must arrive (checked by hand).
- Too many reset attempts from one IP (`authToken` limiter, shared with verify) → 429 (§5).
- A Partner, unverified or admin account can reset; the link itself proves the address.

**Change password**

- Wrong current password five times, then five wrong logins from the same IP → blocked for the
  rest of the window. Accepted: a shared limiter is what keeps guessing impossible.
- Network error after the server saved but before the client stored the new token → the next
  request gets 401 and the user logs in with the new password. Accepted.
- Double-click on **Change password** → the button is disabled while the request runs.
- Password managers: fields use `autocomplete="current-password"` and `"new-password"`, so
  browsers offer to save the new password.

**Screens**

- Mobile at 320 px; touch targets at least 44 px. Every field has a label, and its error is
  linked (NFR-A5). Results are announced in a live region. The flows work with the keyboard only
  (NFR-A3).

## 5. Interface and copy

**Login page:** add the link **New:** "Forgot password?" under the password field. Server or
timeout error: M43 (already in place).

**`/forgot-password`:**

- Title **New:** "Reset your password" — field Email — button **Send reset link**
- After sending (always the same) **New:** "If an account exists for [email], we've sent a link to
  reset your password. It's valid for 30 minutes." — link **Back to login**. ([email] is what the
  user typed in this form, shown back to the same person in the browser. It is never in a server
  error, so NFR-S5 holds.)
- Budget used up: M41.
- IP limit **New:** "Too many reset requests. Try again in an hour."

**`/reset-password`:**

- Title **New:** "Set a new password" — fields New password, Repeat new password — button
  **Set new password**
- Success → the login page with **New:** "Your password has been changed. Log in with your new
  password."
- `TOKEN_INVALID` **New:** "This link has expired or was already used." — link **Request a new
  link** (to `/forgot-password`)
- No token: the same "This link is incomplete…" text as the verify page.
- Too many attempts: the same text as the verify page ("Too many attempts. Wait a few minutes and
  try again.").

**Change password** (account page, section "Password"):

- Fields Current password, New password, Repeat new password — button **Change password**
- Success **New:** "Your password has been changed. You've been logged out on your other devices."
- `WRONG_PASSWORD` **New:** "Your current password is wrong."
- Limiter **New:** "Too many wrong passwords. Wait 15 minutes and try again."

**Email** **New:**

- Subject: "Reset your Wandr password"
- Body: "Someone asked to reset the password for your Wandr account. Open the link and set a new
  password: [link]. The link is valid for 30 minutes and works once. If it wasn't you, ignore this
  email; your password stays the same."

## 6. Out of scope

- "Log out everywhere" as a separate button (changing the password does it).
- Password strength rules beyond 8–128 characters, password history, a strength meter, or a
  show-password toggle.
- An email saying the password was changed (no such email, part 1 §5).
- A reset confirming the email (decided 2026-12-11).
- Two-factor authentication.

## 7. Technical plan

**Server**

- Reuses `AuthToken` and `utils/authTokens.js` from email verification: purpose `reset`, 30 min
  from `LIMITS.resetTokenMinutes`; `revokeOthers` only after a successful send, `discard` after a
  failed one.
- **Link address:** `CLIENT_ORIGIN`.
- **`POST /auth/forgot-password { email }`:**
  1. `forgotPasswordLimiter` (IP, `BURST.forgotPassword` 5 / h) runs first.
  2. `emailService.hasRoom(1)`; false → 503 `EMAIL_BUDGET_EXHAUSTED`.
  3. Answer 200 with an empty body.
  4. Then, not awaited (`setImmediate`, errors caught): `User.findOne({ email })` → skip if not
     found or `deletingAt` → per-account cap → issue → send → `revokeOthers` on success,
     `discard` otherwise.
  5. The **per-account cap** is silent, so it isn't an express middleware: the background task
     calls a `MongoRateLimitStore('forgotPasswordAccount')` directly (`increment('u:<userId>')`)
     and stops when the count is over the new `BURST.forgotPasswordAccount` (3 / h).
  6. Errors in the background part are logged as one `[auth]` line (step name only), never the
     address or the token.
- **`POST /auth/reset-password { token, password }`:** `authTokenLimiter` → validator (8–128) →
  consume → `bcrypt.hash` → `updateOne({ _id, deletingAt: null }, { $set: { passwordHash },
  $inc: { tokenVersion: 1 } })` → delete the user's other `reset` tokens. 200 or 400
  `TOKEN_INVALID`.
- **`POST /account/password { currentPassword, newPassword }`** (`routes/account.routes.js`):
  `tripLimiter` → `verifyJWT` → `loginLimiter` → validator → controller. The `loginLimiter` is the
  **same instance** as on `/auth/login`, so failures share one counter, and it sits **after**
  `verifyJWT`, so bad tokens don't use up password attempts. A wrong current password → 400
  `WRONG_PASSWORD` (counted, because the status is ≥ 400). Success: new hash, `$inc tokenVersion`,
  returns `{ token }` from `generateToken` with the new version.
- **Login:** a fixed dummy hash, made once at startup with the same `SALT_ROUNDS`, is compared when
  the email is unknown or the user has `deletingAt`; the answer is `INVALID_CREDENTIALS` either way.
- **New code** `WRONG_PASSWORD` (400; architecture §21). `TOKEN_INVALID` comes from email
  verification.
- **New burst number:** `forgotPasswordAccount` 3 / h per user (BURST, architecture §12).
- **Template** `emails/resetPassword.js`, registered in `emails/index.js`.

**Client**

- `ForgotPasswordPage` (`/forgot-password`, public): prefill from router state.
- `ResetPasswordPage` (`/reset-password`, public): clears `#token` from the address bar and sends
  the token only on submit; on success, navigates to `/login` with the notice in router state.
- `LoginPage`: the **Forgot password?** link (passing the typed email in router state) and the
  notice after a reset.
- The change-password form on the account page; `AuthContext.setToken()` stores the new token.
- `api/auth.js`: `forgotPassword`, `resetPassword`; `api/account.js`: `changePassword`.

**Texts**

- Every **New** text in §5 goes into architecture part 1 §6.11 and `messages.js` (word-for-word
  test).
- `errorMessage` gets `WRONG_PASSWORD` and the contexts `on: 'forgotPassword'` and
  `on: 'changePassword'` for their `RATE_LIMITED` texts (`authToken` comes from email
  verification).

**Docs**

- Architecture §12 (`forgotPasswordAccount` row), §21 (`WRONG_PASSWORD`), part 1 §6.11.
- Audit §8 Group 4: JWT revocation done; Group 5: the login timing and forgot-password items done.

## 8. How to test

**Server**

- Forgot password: the same status, body and (roughly) time for a known and an unknown email,
  with the lookup and send stubbed slow to prove they don't delay the answer.
- Budget used up → M41 for both, and no lookup.
- The email is sent only for a known, non-deleting address (Brevo mocked), with a link to the
  `CLIENT_ORIGIN` address.
- Per-account cap: the 4th request in an hour answers 200 and sends nothing. Per-IP limit: the 6th
  request gets 429.
- A failed send keeps the older reset link working.
- Reset: once (200); twice, expired, unknown, malformed and verify-purpose tokens
  (`TOKEN_INVALID`). Old JWTs rejected after reset (401 `INVALID_TOKEN`); other reset tokens
  deleted, verify tokens kept; an unverified user stays unverified.
- Change password: wrong current (400, counted, the limiter blocks the 11th failure including
  failed logins); a bad JWT doesn't count; success returns a new working token, and the old one
  stops working.
- Login timing for unknown and deleting accounts (the compare is called).
- No token or email address in any log.

**Client**

- The reset page sends nothing on load and clears `#token`.
- The forgot page is prefilled from the login page.
- Messages map.

**By hand, with Brevo**

- Forgot password → email (through Brevo's redirect) → reset on a phone → the laptop session is
  logged out.
- Change password on the laptop → a second tab on the laptop keeps working, and the phone is logged
  out.
- Keyboard only; 320 px.

## 9. Progress log

- 2026-12-13: server part done on `feature/accounts`:
  - `utils/password.js` (shared hashing, dummy compare for unknown and deleting accounts at login)
    and `validators/password.js` (one 8–128 rule).
  - `POST /auth/forgot-password`: per-IP limiter, `hasRoom(1)` before any lookup, the same `200 {}`
    for every address; lookup, per-account cap, token and email run after the response
    (`services/passwordResetService.js`, `emails/resetPassword.js`).
  - `POST /auth/reset-password` and `POST /account/password` (new `routes/account.routes.js`), both
    bumping `tokenVersion`; `WRONG_PASSWORD`.
  - Registration accepts a missing `termsAccepted` (`needsTerms: true`) until the client sends it
    (`TODO(contract)`, removed in the contract PR).
  - Tests: `test/api.passwordReset.test.js`, `test/api.changePassword.test.js`, login timing in
    `test/api.auth.test.js`.
  - Left: the client part (after the email-verification client and account settings), texts in
    part 1 §6.11 and `messages.js`, and the checks by hand with Brevo.
- 2026-12-14: client part for forgot and reset done (PR 2): **Forgot password?** on the login page
  (the typed email in router state), `/forgot-password` (the same answer for every address, M41,
  the IP limit text), `/reset-password` (`useLinkToken` clears `#token`; sent only with the form
  through `useAction`, once; client checks 8–128 and matching; this device logged out on success),
  the notice on the login page. Texts in part 1 §6.11 and `messages.js`. Left: the change-password
  form (with the account page) and the checks by hand with Brevo.
