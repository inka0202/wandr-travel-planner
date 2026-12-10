# Password reset and change

**Status:** draft
**Priority:** high
**Risk level:** full
**Uses shared modules:** emailService, rate-limit store

## 1. Goal

Let users get back into their account when they forget the password, and change it when they
know it, without revealing who has an account and while logging out every other session.

## 2. Use cases

Brief 3.2; UC-1 E3 ("Forgot password"); requirements NFR-S2, NFR-S6; architecture §12
(`forgotPassword`), §16.2–§16.3; audit §8 Group 5 (login timing for unknown emails).

## 3. Acceptance criteria

**Forgot password**

- [ ] The Login page has a **"Forgot password?"** link to `/forgot-password`, where the user
      enters an email.
- [ ] `POST /auth/forgot-password` always answers **the same, in the same time**, whether the
      email exists or not. The email is sent in the background (not awaited).
- [ ] If the email exists, it gets a reset link valid for **30 minutes, single use**; older reset
      links of that user stop working.
- [ ] If the priority-1 email budget is used up, **everyone** gets M41, checked **before** looking
      up the email, so the answer still reveals nothing (NFR-S6).
- [ ] Limited to 5 an hour per IP (§12).

**Reset**

- [ ] The link is `${CLIENT_ORIGIN}/reset-password#token=…`. Opening it never uses the token: the page
      asks for the new password twice and sends the token only on **"Set new password"**.
- [ ] A valid token saves the new bcrypt hash, **logs out every session** (`tokenVersion + 1`) and
      deletes the user's other reset tokens. The user is then sent to the login page.
- [ ] Expired, used or unknown token → `TOKEN_INVALID`.

**Change password** (logged in, on the account page)

- [ ] Needs the current password and a new one (8–128 characters, like registration).
- [ ] A wrong current password → `WRONG_PASSWORD`. It counts towards the login limiter (10 failed
      / 15 min), so it can't be used to guess passwords.
- [ ] Success logs out **every other** session: the response carries a new token for this one.

**Login hardening**

- [ ] Login for an unknown email does a dummy bcrypt compare, so it takes as long as a wrong
      password (audit Group 5).

## 4. Edge cases and errors

- Unknown email, malformed email, deleted account → the same "check your inbox" answer.
- Brevo down after answering → nothing to tell the user (the answer was already sent); logged as
  `[email]`. They can try again.
- Two reset tabs: the first "Set new password" wins, the second gets `TOKEN_INVALID`.
- Reset while logged in on this device: this device is logged out too, and goes to login.
- Passwords don't match (client check) → **New:** "The passwords don't match."
- New password too short/long → the existing field hints ("At least 8 characters", "Maximum 128
  characters").
- A Partner or unverified account can reset too (reset doesn't need a verified email: the link
  itself proves the address).

## 5. Interface and copy

**Login page:** add the link **New:** "Forgot password?" under the password field.

**`/forgot-password`:**

- Title **New:** "Reset your password" — field Email — button **Send reset link**
- After sending (always the same) **New:** "If an account exists for [email], we've sent a link to
  reset your password. It's valid for 30 minutes." — link **Back to login**
- Budget used up: M41.

**`/reset-password`:**

- Title **New:** "Set a new password" — fields New password, Repeat new password — button
  **Set new password**
- Success → login page with **New:** "Your password has been changed. Log in with your new
  password."
- `TOKEN_INVALID` **New:** "This link has expired or was already used." — link **Request a new
  link**
- No token: the same "This link is incomplete…" text as the verify page.

**Change password** (account page): fields Current password, New password, Repeat new password —
button **Change password** — success **New:** "Your password has been changed. You've been logged
out on your other devices." — `WRONG_PASSWORD` **New:** "Your current password is wrong."

**Email** **New:**

- Subject: "Reset your Wandr password"
- Body: "Someone asked to reset the password for your Wandr account. Open the link and set a new
  password: [link]. The link is valid for 30 minutes and works once. If it wasn't you, ignore this
  email; your password stays the same."

## 6. Out of scope

- "Log out everywhere" as a separate button (changing the password does it).
- Password strength rules beyond 8–128 characters.
- Telling the user by email that the password was changed (no such email, part 1 §5).

## 7. Technical plan

- Reuses `AuthToken` and `utils/authTokens.js` from email verification (purpose `reset`, 30 min
  from `LIMITS.resetTokenMinutes`).
- **Routes:** `POST /auth/forgot-password { email }` (`forgotPassword` limiter; `hasRoom(1)` →
  findOne → if found: issue + send without awaiting → always 200); `POST /auth/reset-password {
  token, password }` (`authToken` limiter; consume, hash, `$inc tokenVersion`, delete other reset
  tokens); `POST /account/password { currentPassword, newPassword }` (login; failed attempts
  counted by the login limiter; `$inc tokenVersion`; returns a new token).
- **Login:** dummy `bcrypt.compare` against a fixed hash when the email is unknown.
- **New code** `WRONG_PASSWORD` (architecture §21, `messages.js`); `TOKEN_INVALID` from email
  verification.
- **Template** `emails/resetPassword.js`.
- **Client:** `ForgotPasswordPage`, `ResetPasswordPage` (token only on submit), the login link and
  notice, the change-password form on the account page; `AuthContext` stores the new token after a
  change.

## 8. How to test

- Server: same status, body and (roughly) time for a known and an unknown email; budget used up →
  M41 for both, and no lookup; the email sent only for a known address (Brevo mocked); the link
  goes to `CLIENT_ORIGIN`; reset once (200), twice / expired / unknown / verify-purpose token
  (`TOKEN_INVALID`); old JWTs rejected after reset (401 `INVALID_TOKEN`); other reset tokens
  deleted; change password: wrong current (counted, limiter blocks the 11th), success returns a new
  working token and the old one stops working; login timing for unknown emails (compare called).
- Client: the reset page sends nothing on load; messages map.
- By hand with Brevo: forgot → email → reset on a phone → the laptop session is logged out.

## 9. Progress log

- 2026-12-10: draft spec.
