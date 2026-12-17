# Email verification

**Status:** done
**Priority:** high. Foundation for every "verified only" rule; build first, because password reset
reuses its token module.
**Risk level:** full
**Uses shared modules:** emailService, PLANS (unverified plan), can() (tested only), rate-limit store

## 1. Goal

Every account that saves, shares, rates or buys must belong to a real inbox its owner controls.
For the user, this means password reset can reach them, and nobody else can lock them out of
their own address. For Wandr, it keeps fake accounts away from the shared limits and budgets.
Registration also records the 18+ / Privacy Policy confirmation, and the `/privacy` page it links
to ships with this feature.

## 2. Use cases

- Brief 3.1.
- UC-1 1.2 (register) and E1 (email not verified, 2a resend, 2b confirm on any device).
- Requirements NFR-S2, NFR-S5, NFR-S6, NFR-G1, NFR-G4, NFR-G5, NFR-A5, NFR-D1.
- Architecture §1.1 (Unverified type), §1.2, §5 (priority 1), §6.2 (M9–M11), §9.2 (AuthToken),
  §9.4 (MVP users count as verified), §10.2 (`planKeyOf`), §12 (`resendVerification`), §16.

## 3. Acceptance criteria

**Registration**

- [ ] The Register page has a required checkbox: "I am at least 18 years old and I have read the
      Privacy Policy." It starts unticked. "Privacy Policy" links to `/privacy` and opens in a
      new tab, so the half-filled form isn't lost. **Create account** stays disabled until the
      box is ticked.
- [ ] The server refuses registration unless `termsAccepted` is the boolean `true` (missing,
      `false` or `"true"` → 400 `VALIDATION_ERROR`).
- [ ] A new account is **unverified** (`emailVerifiedAt: null`) with `termsAcceptedAt` set to now.
      The temporary "registration counts as verified" is removed.
- [ ] Registration logs the user in (as today), returns them to the page they came from (`?next=`)
      and sends the verification email (priority 1) with a single-use link valid for 24 hours.
      (Keeping unsaved favourites through the login redirect needs the device draft, which comes
      with trip editing, audit Group 5.)
- [ ] The response says whether the email went out (`emailSent`). Registration never fails because
      of email: if sending fails, the account is still created and the banner offers **Resend**.

**The link and the `/verify-email` page**

- [ ] The link is `<client address>/verify-email#token=…`, where the client address is
      `CLIENT_ORIGIN` (decided 2026-12-11).
- [ ] Opening the link **never uses the token.** The page reads the token, removes it from the
      address bar (so it isn't left in history or a screenshot) and shows **Confirm email**. Only
      pressing it sends the token to the server.
- [ ] Confirming works on any device, logged in or not, and also when this device is logged in as
      a different account. It confirms the account the link belongs to, never the session's.
- [ ] A token works once and only for 24 hours. Only its SHA-256 hash is stored. A reset token sent
      to this endpoint is rejected like an unknown one.
- [ ] Confirming doesn't log anyone in. **Go to my trips** opens `/trips`, through login if needed.

**After confirming**

- [ ] The account is verified at once and becomes Free (`planKeyOf`, architecture §10.2).
- [ ] If the confirming device is logged in as that account, the banner disappears straight away.
- [ ] Any other open page of that account picks it up on its next `/auth/me`: on reload, when the
      tab or the browser window gets focus again, and after a trip is saved. No reload is needed
      to save.
- [ ] **Save trip** always asks the server, which reads verification from the database. A user who
      saw M9, confirmed on their phone and presses **Save trip** again on the laptop (same search
      page, still open) saves the trip (UC-1 E1 2b).

**Resend**

- [ ] A logged-in unverified user sees **Resend verification email** in the banner, on the account
      page, and next to M9 (save trip, save a copy). M10 and M11 get it when ratings and Stripe
      land.
- [ ] Resending sends a new 24-hour link. Older links stop working **once the new email is
      accepted by Brevo**. If sending fails, the older links keep working.
- [ ] Limit: 3 an hour per user and 10 an hour per IP. Failed sends count too. Over the limit →
      429 `RATE_LIMITED` with its own message (§5).
- [ ] An already verified user gets 409 `ALREADY_VERIFIED` and no email. The client then refreshes
      `/me` and hides the banner.
- [ ] While a resend is in progress, the button shows a loading state and can't be pressed again.

**What unverified users can and can't do** (enforced by PLANS and `can()`; tested here)

- [ ] They can log in, search as a guest would (30 a day once search counting lands), open public
      links, and use the account page (display name, change password, delete account).
- [ ] They can't save trips (M9) or a copy (M9), and they can't be added to trips (M16). Rating
      (M10) and buying (M11) are blocked once those features exist.

**Account banner**

- [ ] Shown at the top of every page to a logged-in unverified user, except on `/verify-email`.
- [ ] It can be dismissed. It stays hidden until the page reloads; the dismissal is kept in
      memory only, so nothing new is stored on the device (NFR-G5).

**Privacy Policy page**

- [ ] `/privacy` is public (no login), linked from the footer, the Register checkbox and the terms
      modal (account settings spec). It never shows the terms modal itself.
- [ ] It covers what NFR-G1, NFR-G3, NFR-G5, NFR-G7–G9 and requirements §6.2–§6.3 require (§5),
      and shows a "Last updated" date.

## 4. Edge cases and errors

**Sending**

- Email budget used up at registration → account created, `emailSent: false`, banner shows M41.
- Email budget used up at resend → 503 `EMAIL_BUDGET_EXHAUSTED` → M41.
- Brevo down or not configured → `emailSent: false` (registration) / 503 `EMAIL_UNAVAILABLE`
  (resend) → **New** messages (§5).
- Brevo accepts the email but the address doesn't exist (typo). Wandr can't tell. The banner names
  the address, so the user can spot the typo. Changing the email is out of scope, so they delete
  the account on `/account` (allowed while unverified) and register again.

**Tokens**

- Expired, used, unknown or malformed token (wrong length or characters) → 400 `TOKEN_INVALID`,
  the same for all, so there's no hint which.
- An email scanner opening the link (Outlook Safe Links, Brevo's click redirect) can't use the
  token, because opening does nothing.
- The link passes through Brevo's click-tracking redirect (NFR-G7). The `#token` part must still
  arrive (checked by hand, §8).
- Two **Confirm** presses at once (two tabs) → one succeeds, the other gets `TOKEN_INVALID`. The
  account is verified either way. In one tab, the button is disabled after the first press.
- A link from before a resend → `TOKEN_INVALID`.
- Confirming an account that is being deleted or is deleted → `TOKEN_INVALID`.
- Network error on **Confirm** → the usual connection message. The token wasn't used, so the user
  can press again.
- `TOKEN_INVALID` text depends on who is looking (§5): logged out, logged in and unverified (with
  **Resend**), or logged in and already verified.
- No token in the address → "This link is incomplete…" and no request is sent.

**Accounts**

- Someone registers with another person's email. That person gets an email they didn't ask for,
  and the text tells them to ignore it. They can't register (`EMAIL_EXISTS`), but they can use
  Forgot password (reset works for unverified accounts), log in and confirm. A reset doesn't
  confirm the email by itself (decided 2026-12-11).
- Unverified accounts that never confirm are kept (cleanup is out of scope).
- Registering with an email that is already registered → unchanged (`EMAIL_EXISTS`, UC-1 E4).
- An email from a finished account deletion can register again. One still being deleted gets
  `EMAIL_EXISTS` (account settings spec).
- MVP users migrated with `emailVerifiedAt = createdAt` count as verified (§9.4) and never see the
  banner.
- A 401 during resend → logout, as everywhere.
- Too many confirm attempts from one IP → 429 from the `authToken` limiter (§5).

**Screens**

- Mobile (320 px and up): the banner wraps onto several lines and never covers the navbar. Buttons
  and the banner's dismiss control are at least 44 × 44 px (NFR-A5).
- Keyboard and screen readers: the checkbox has a real label, and its error is linked to it. The
  banner and the verify page's results are announced (live region). The dismiss control has an
  accessible name ("Dismiss").

## 5. Interface and copy

**Register page:** the existing fields, then the checkbox, then **Create account**.

**Account banner** (logged-in unverified user):

- Email sent **New:** "Confirm your email to save trips and rate attractions. We sent a link to
  [email]." — **Resend verification email**
- Email not sent at registration (Brevo) **New:** "Confirm your email to save trips and rate
  attractions. We couldn't send the link to [email] yet." — **Resend verification email**
- Email not sent at registration (budget): M41 with **Resend verification email**.
- After resending **New:** "We sent a new link to [email]. It's valid for 24 hours."
- Resend limit reached **New:** "You've asked for several links in the last hour. Try again
  later."

([email] is the account's own stored address, not user input from this request, so NFR-S5 allows
it.)

**`/verify-email` page:**

- Title **New:** "Confirm your email" — button **Confirm email**
- Success **New:** "Your email is confirmed." — button **Go to my trips**
- `TOKEN_INVALID`, logged out **New:** "This link has expired or was already used. Log in and
  request a new one."
- `TOKEN_INVALID`, logged in and unverified **New:** "This link has expired or was already used."
  — **Resend verification email**
- `TOKEN_INVALID`, logged in and verified **New:** "This link has expired or was already used." —
  **Go to my trips**
- No token **New:** "This link is incomplete. Open the link from your email again."
- Too many attempts (`authToken` limiter) **New:** "Too many attempts. Wait a few minutes and try
  again."

**Other messages:** M9, M10, M11 (with **Resend verification email**), M41.
`ALREADY_VERIFIED` **New:** "Your email is already confirmed." `EMAIL_UNAVAILABLE` **New:** "We
couldn't send the email right now. Try again in a moment."

**Email** (plain text + simple HTML, English), **New:**

- Subject: "Confirm your Wandr email"
- Body: "Hi[ name], please confirm this email address for your Wandr account. Open the link and
  press Confirm email: [link]. The link is valid for 24 hours. If you didn't create a Wandr
  account, you can ignore this email."
- "[ name]" is the display name when one is set; otherwise just "Hi,". New accounts have no name
  yet, so in practice it's "Hi,".

**`/privacy` page** (plain page). Sections:

- "Who runs Wandr": a student engineering project at WAB Wrocław, not a registered business; no
  named person (NFR-G1, D5).
- "What we store and why" (requirements §6.2).
- "Who else receives data" (§6.3), including Brevo's redirect address and Google Gemini.
- "How long we keep it", including chat messages staying as "Deleted user" after an account is
  deleted.
- "Cookies and device storage" (NFR-G5): no cookies; the login token and the guest draft in
  browser storage, and the PWA cache. Stripe's own cookies on its page (NFR-G8).
- "Email" (NFR-G7): anonymous open and click counts only.
- "AI assistant" (NFR-G9).
- "Minimum age": 18, and why (NFR-G4).
- "Your rights": deleting the account in the app. There is no contact address during the student
  project (NFR-G2, NFR-G3).

The full text is drafted in this branch for review.

## 6. Out of scope

- Partner registration (`/auth/register-partner`): comes with the Partner feature, which reuses
  this checkbox and email.
- Search limits for unverified users (30 a day): with search counting; PLANS already has the
  number.
- Changing the email address, or resending to a different address.
- Deleting unverified accounts that never confirm.
- A password reset confirming the email (decided 2026-12-11: kept separate).
- Rating, buying Plus or placements (M10 and M11 appear when those features exist).
- Keeping unsaved favourites through registration (the device draft, with trip editing).

## 7. Technical plan

**Server**

- **Model** `AuthToken` `{ user, purpose: 'verify' | 'reset', tokenHash (unique), expiresAt }`,
  TTL index on `expiresAt`, index on `{ user, purpose }`. Added to the sync-indexes `MODELS`.
  Shared with password reset.
- **`utils/authTokens.js`:**
  - `issue(userId, purpose, ttlMs)`: 32 random bytes, base64url. Stores the SHA-256 hash, returns
    `{ token, tokenHash }`.
  - `revokeOthers(userId, purpose, keepHash)`: called only after emailService reports `sent`.
  - `discard(tokenHash)`: on a failed send the new token is deleted, so older links keep working.
  - `consume(token, purpose)`: `findOneAndDelete({ tokenHash, purpose, expiresAt > now })`. A
    malformed token is hashed and misses like any other.
- **Link address:** `CLIENT_ORIGIN` (the one client address). Nothing new to set.
- **`POST /auth/register`:** `termsAccepted` must be the boolean `true` (validator). Creates the
  user with `emailVerifiedAt: null`, `termsAcceptedAt: now`. Issues a `verify` token and **awaits**
  the send (Brevo has the 8 s timeout), because the response reports `emailSent`, and on a failed
  send `emailError` (`EMAIL_BUDGET_EXHAUSTED` or `EMAIL_UNAVAILABLE`, the resend codes) so the
  banner can pick its text. A failed send discards the token. Remove the `TODO(verification)` line.
  `displayName` follows the account settings rules (trimmed, ≤ 60, no control characters, empty →
  no name), because it goes into the email.
- **`POST /auth/verify-email { token }`:** no login; `authTokenLimiter`. Consumes the token, then
  `updateOne({ _id, deletingAt: null, emailVerifiedAt: null }, { $set: { emailVerifiedAt: now } })`.
  No user, or `deletingAt` set → 400 `TOKEN_INVALID`. Already verified → 200 (the token is used
  either way).
- **`POST /auth/resend-verification`:** `resendVerificationIpLimiter` (IP) → `verifyJWT` →
  `resendVerificationUserLimiter` (key `u:<userId>`). Already verified → 409 `ALREADY_VERIFIED`.
  Issues a token, sends; `sent` → `revokeOthers` and 200; `BUDGET` → 503
  `EMAIL_BUDGET_EXHAUSTED`; `PROVIDER` / `NOT_CONFIGURED` → 503 `EMAIL_UNAVAILABLE`.
- **Limiters** (`middleware/rateLimit.js`, MongoDB store, numbers from `BURST`):
  - `authTokenLimiter`: new `BURST.authToken` 20 / 15 min per IP, shared by verify and reset
    (architecture §12 gets the row).
  - `resendVerificationIpLimiter` (`perIp` 10 / h) and `resendVerificationUserLimiter` (`perUser`
    3 / h, `keyGenerator` returns `u:<userId>`; the store hashes every key, so no user ID is
    stored in clear).
- **New codes** (architecture §21): `TOKEN_INVALID` (400), `ALREADY_VERIFIED` (409),
  `EMAIL_UNAVAILABLE` (503; from emailService `PROVIDER` or `NOT_CONFIGURED`).
- **Template** `emails/verifyEmail.js`: plain text + simple HTML, the link HTML-escaped; registered
  in `emails/index.js`.
- **Logs:** never the email address or the token (`[email]` from emailService only).

**Client**

- `RegisterPage`: the checkbox (`termsAccepted`), button disabled until ticked.
- `VerifyEmailPage` (`/verify-email`, public): reads `#token` once, clears it with
  `history.replaceState`, posts it only on **Confirm email**, button disabled after the first press.
- `VerifyBanner` in `RootLayout`, hidden on `/verify-email`; dismissal in React state only.
- `AuthContext`: `refreshUser()` (also on `visibilitychange` and window `focus` while unverified,
  one request when both fire; and after a successful save by a user shown as unverified); keeps
  the registration's `emailSent` in memory for the banner variant.
- `ResendVerificationButton`, used by the banner, the account page and next to M9 on save.
- `PrivacyPage` (`/privacy`, public) and the footer link.
- `api/auth.js`: `verifyEmail(token)`, `resendVerification()`.

**Texts**

- Every **New** text in §5 is added to **architecture part 1** (a new §6.11 "Accounts") and to
  `messages.js`, because `test/messages.test.js` checks each text word for word against the doc.
- `errorMessage` gets the codes above and the contexts `on: 'resendVerification'` and
  `on: 'authToken'` for their `RATE_LIMITED` texts.

**Docs**

- Architecture §12 (`authToken` row), §21 (new codes), part 1 §6.11.

## 8. How to test

**Server**

- Register: without the checkbox, with `false` and with `"true"` (all 400). A new user is
  unverified with `termsAcceptedAt` set.
- `verifyEmail` is sent with a link to the `CLIENT_ORIGIN` address (Brevo mocked); the token in the
  link is the one stored as a hash.
- Verify: once (200), twice, expired, unknown, malformed, a reset-purpose token, and for a user
  with `deletingAt` (all `TOKEN_INVALID`). Parallel verify: one wins.
- Resend: invalidates older links only after a successful send; a failed send keeps the old link
  working. Limits: 3 per user, 10 per IP, failed sends counted. Already verified → 409, no email.
- Budget used up and Brevo down, at register and at resend.
- No token or email address in any log line, and none stored in clear in `ratelimits`.
- An unverified user can't save a trip (M9); right after verifying, the same token saves.

**Client**

- Messages map, including all three `TOKEN_INVALID` variants.
- The verify page calls no API until the button is pressed, and the address bar no longer has
  `#token`.
- The banner hides on dismiss and comes back on reload.

**By hand, with a real Brevo key**

- Register, receive the email, open it on a phone (through Brevo's redirect), confirm. Back on the
  laptop, switch to the tab and save the trip without reloading.
- Mobile layout at 320 px; keyboard only.

## 9. Progress log

- 2026-12-11: server part done: `AuthToken`, `utils/authTokens.js`, `services/verificationService.js`,
  `termsAccepted` on register, verify and resend endpoints, limiters, template, tests
  (`test/api.verification.test.js`).
- 2026-12-13: released in three PRs, so the server merges first (DoD): server (with password reset
  and account settings), then the client once Render is live, then a contract PR. Until the client
  is live, register accepts a **missing** `termsAccepted` and saves `termsAcceptedAt: null`
  (`needsTerms: true`, like MVP users); `false` or `"true"` still get 400. The contract PR makes it
  required again, as §3 says.
- 2026-12-14: client part done (PR 2): Register checkbox (`components/auth/TermsCheckbox.jsx`, also
  for the terms modal), `/verify-email` (`hooks/useLinkToken.js` reads and clears `#token`;
  `hooks/useAction.js` sends it only on **Confirm email**, once), `VerifyBanner` in `RootLayout`,
  `ResendVerification` (banner and next to M9 on save; the account page adds it with account
  settings), `AuthContext.refreshUser` (also when the tab comes back into focus) and
  `emailDelivery` for the banner text, `/privacy` (draft text for review) and the footer link.
  The banner also updates on window `focus` and after a successful save (decided 2026-12-14, no
  polling).
  Texts in part 1 §6.11 and `messages.js`.
- 2026-12-14: contract PR (PR 3): `termsAccepted` is required again (missing → 400
  `VALIDATION_ERROR`, as §3 says) and new accounts always get `termsAcceptedAt`; the temporary path
  and its test are removed.
- 2026-12-16: rating is built by `feature/ratings`: an unverified user's **Rate** shows M10 with **Resend verification email**, and the server refuses with `EMAIL_NOT_VERIFIED`.
- 2026-12-17: Featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`): M11 is only "Confirm your email to upgrade to Wandr Plus". Partner registration is built by `feature/partner-reports`.
