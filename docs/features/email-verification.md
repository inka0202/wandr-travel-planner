# Email verification

**Status:** draft
**Priority:** high (foundation for every "verified only" rule)
**Risk level:** full
**Uses shared modules:** emailService, PLANS (unverified plan), rate-limit store

## 1. Goal

Make sure every account belongs to a real, reachable email address before it can save trips, share
or rate. It also gives password reset a working address to send to.

## 2. Use cases

Brief 3.1; UC-1 1.2 (register) and E1 (email not verified); requirements NFR-S2, NFR-S6, NFR-G1,
NFR-G4; architecture §9.2 (AuthToken), §12 (`resendVerification`), §16.

## 3. Acceptance criteria

**Registration**

- [ ] The Register page has a required checkbox: "I am at least 18 years old and I have read the
      Privacy Policy." with "Privacy Policy" linking to `/privacy`. The button stays disabled until
      it is ticked, and the server refuses a registration without `termsAccepted: true` (400).
- [ ] A new account is **unverified** (`emailVerifiedAt: null`) and has `termsAcceptedAt` set.
      The temporary "registration counts as verified" is removed.
- [ ] Registration logs the user in (as today) and sends a verification email (priority 1) with a
      single-use link valid for 24 hours. The response says whether it was sent: `emailSent`.
- [ ] If the email couldn't be sent, the account is still created, and the user sees how to resend.

**The link**

- [ ] The link is `${APP_URL}/verify-email#token=…`. Opening it **never uses the token**: the page
      shows a **"Confirm email"** button, and only pressing it sends the token to the server.
- [ ] Confirming works on any device, logged in or not.
- [ ] A token works once and only for 24 hours. Only its SHA-256 hash is stored.
- [ ] After confirming, the user is verified at once; a page already open on another device picks it
      up on the next `/auth/me` (e.g. reload).

**Resend**

- [ ] A logged-in unverified user can press **"Resend verification email"** wherever M9/M10/M11 is
      shown and in the account banner. It sends a new link and invalidates the older ones.
- [ ] Resend is limited to 3 an hour per user and 10 an hour per IP (§12). An already verified user
      gets `ALREADY_VERIFIED` and no email.

**What unverified users can do** (already enforced by PLANS and `can()`; tested here)

- [ ] Search like a guest (30 a day, when search counting lands), but not save trips (M9), not
      save a copy (M9), not be added to trips (M16).

**Privacy Policy page**

- [ ] `/privacy` exists, is linked from the footer and the Register page, and says what NFR-G1,
      NFR-G5 and requirements §6 require (see §5).

## 4. Edge cases and errors

- Email budget used up at registration → account created, `emailSent: false`, banner with M41.
- Email budget used up at resend → 503 `EMAIL_BUDGET_EXHAUSTED` → M41.
- Brevo down or not configured → `emailSent: false` / 503 `EMAIL_UNAVAILABLE` → **New** message.
- Expired, used or unknown token → 400 `TOKEN_INVALID`, the same for all three (no hint which).
- Token already used by an email scanner: impossible, because opening the link does nothing.
- Two "Confirm" presses at once (two tabs) → one succeeds, the other gets `TOKEN_INVALID`; the
  account is verified either way.
- Confirming an account that is being deleted → `TOKEN_INVALID`.
- Registration with an email already registered → unchanged (`EMAIL_EXISTS`, §6.10).
- Mobile: the verify page and banner work on a narrow screen; the button is at least 44 px high.

## 5. Interface and copy

**Register page:** existing fields + the checkbox above, then "Create account".

**Account banner** (top of every page for a logged-in unverified user, dismissible for the session):

- **New:** "Confirm your email to save trips and rate attractions. We sent a link to [email]."
  — **Resend verification email**
- After resending, **New:** "We sent a new link to [email]. It's valid for 24 hours."

**`/verify-email` page:**

- Title **New:** "Confirm your email" — button **Confirm email**
- Success **New:** "Your email is confirmed." — button **Go to my trips**
- `TOKEN_INVALID` **New:** "This link has expired or was already used. Log in and request a new
  one."
- No token in the address **New:** "This link is incomplete. Open the link from your email again."

**Other messages:** M9, M10, M11 (with **Resend verification email**), M41 (budget used up),
`ALREADY_VERIFIED` **New:** "Your email is already confirmed.", `EMAIL_UNAVAILABLE` **New:** "We
couldn't send the email right now. Try again in a moment."

**Email** (plain text + simple HTML, English), **New:**

- Subject: "Confirm your Wandr email"
- Body: "Hi[ name], please confirm this email address for your Wandr account. Open the link and
  press Confirm email: [link]. The link is valid for 24 hours. If you didn't create a Wandr
  account, you can ignore this email."

**`/privacy` page** (plain page, linked in the footer): sections "Who runs Wandr" (a student
engineering project at WAB Wrocław, not a registered business; NFR-G1), "What we store and why"
(requirements §6.2), "Who else receives data" (§6.3), "How long we keep it", "Cookies and device
storage" (NFR-G5: no cookies, the login token and the guest draft in browser storage), "Your
rights". The full text is drafted in this branch for review.

## 6. Out of scope

- Partner registration (`/auth/register-partner`): with the Partner feature.
- Search limits for unverified users (30 a day): with search counting; PLANS already has the number.
- Changing the email address.
- Rating, buying Plus or placements (M10, M11 appear when those features exist).

## 7. Technical plan

- **Model** `AuthToken` `{ user, purpose: 'verify' | 'reset', tokenHash (unique), expiresAt }`,
  TTL index; added to the sync-indexes MODELS. Shared with password reset.
- **`utils/authTokens.js`**: `issue(user, purpose)` (32 random bytes base64url, stores the
  SHA-256 hash, deletes older tokens of that purpose, returns the raw token) and
  `consume(token, purpose)` (`findOneAndDelete({ tokenHash, purpose, expiresAt > now })`).
- **Env:** `APP_URL` becomes **required** (§22): must be one of `CLIENT_ORIGIN`. Set it on Render
  before deploying.
- **Routes:** `POST /auth/register` (+ `termsAccepted`, sends `verifyEmail`, returns `emailSent`);
  `POST /auth/verify-email { token }` (no login; own `authToken` limiter); `POST
  /auth/resend-verification` (login, `resendVerification` limiter per user + IP).
- **New codes** (added to architecture §21 and `messages.js`): `TOKEN_INVALID`,
  `ALREADY_VERIFIED`, `EMAIL_UNAVAILABLE`. **New burst number:** `authToken` 20 / 15 min per IP
  (BURST + §12).
- **Template** `emails/verifyEmail.js`.
- **Client:** Register checkbox; `VerifyEmailPage` (reads `#token`, never sends it on load);
  `VerifyBanner` in the layout; `AuthContext.refreshUser()`; Resend button next to M9 on save;
  `PrivacyPage` + footer link. All texts in `messages.js` and part 1 §6.
- **Remove** the `TODO(verification)` line in `auth.controller.js`.

## 8. How to test

- Server: register without the checkbox (400); new user unverified + `termsAcceptedAt` set;
  `verifyEmail` sent with a link to `APP_URL` (Brevo mocked; the token in the link is the one
  stored as a hash); verify once (200), twice (`TOKEN_INVALID`), expired, unknown, wrong purpose;
  parallel verify (one wins); resend invalidates older links; resend limits (3/user, 10/IP);
  already verified; budget used up and Brevo down on register and resend; no token or address in
  logs; unverified user can't save a trip (M9).
- Client: messages map; the verify page doesn't call the API until the button is pressed.
- By hand, with a real Brevo key: register, receive the email, confirm on a phone, save a trip
  on the laptop after reloading.

## 9. Progress log

- 2026-12-10: draft spec.
