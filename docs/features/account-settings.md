# Account settings

**Status:** done
**Priority:** high
**Risk level:** full
**Uses shared modules:** tripService (owned-trip deletion), can() (indirectly, through the trip
membership rules), emailService (via resend)

## 1. Goal

One page where users manage their account: display name, email confirmation, password, and
deleting the account with all its data. Deleting in the app is the only privacy right offered
during the student project (NFR-G3), so it must remove everything it promises.

The same feature asks existing MVP users, once, to confirm the 18+ / Privacy Policy terms that new
users accept at registration.

## 2. Use cases

- Brief 3.2 ("Change password and delete account options on a new account settings page"; what
  deletion removes).
- Architecture §1.2 (every logged-in account type can use the page), §2.1 (deletion), §6.4 (M31a,
  M31b), §6.9 (terms modal), §9.4 (existing users and the terms), §9.5 (account deletion).
- Part 1 §6.7 (the display-name prompt in chat uses the same field).
- Requirements NFR-G3, NFR-G4, NFR-A3, NFR-A5, NFR-D1.
- Audit §8 Group 5 ("replace the ProfilePage stub").

## 3. Acceptance criteria

**The page**

- [ ] `/account` replaces the `/profile` stub, and `/profile` redirects there. It needs login;
      logged-out visitors go to login with `?next=/account`.
- [ ] The navbar links to it. The link shows the display name, or "Account" when there is none.
      Long names are cut with an ellipsis.
- [ ] Sections, in order: "Profile" (email read-only, email status, display name), "Password"
      (change form, password reset spec) and "Delete account".
- [ ] The page is the same for every logged-in account type (unverified, Free, Plus, Partner,
      admin). Only the delete confirmation text differs (§5).

**Display name**

- [ ] Can be set, changed or cleared with `PATCH /account { displayName }`.
- [ ] Spaces at both ends are trimmed. Empty or spaces only → saved as no name (`null`). At most 60
      characters after trimming; the field stops input at 60.
- [ ] Line breaks and other control characters are rejected (400 `VALIDATION_ERROR`). Emoji and
      letters from any language are allowed. The name is always shown as plain text.
- [ ] After saving, the navbar shows the new name at once (`AuthContext.updateUser()`), and
      "Saved." appears next to the button. **Save** is disabled while nothing has changed and while
      saving.
- [ ] Names aren't unique, and a name may look like anything (even an email address): it's only a
      label for other members of shared trips.

**Email status**

- [ ] Verified: "Email confirmed".
- [ ] Unverified: "Not confirmed yet" with **Resend verification email**, which behaves exactly as
      in the email verification spec (limits, messages).

**Change password**

- [ ] As in the password reset spec.

**Terms for existing users**

- [ ] A user with `needsTerms: true` (`termsAcceptedAt` null, MVP accounts) sees the blocking
      **"Before you continue"** modal (part 1 §6.9) on every page until they accept, except on
      `/privacy`.
- [ ] **Continue** is active only once the checkbox is ticked, and saves it with
      `PATCH /account { termsAccepted: true }`. **Log out** is the only other way out.
- [ ] The modal can't be closed: no ✕, Esc does nothing, clicking outside does nothing. The page
      behind can't be used. Focus stays inside the modal.
- [ ] "Privacy Policy" in the modal opens `/privacy` in a new tab.
- [ ] The server sets `termsAcceptedAt` only once. `true` again → 200 and the date stays.
      `termsAccepted: false` → 400.
- [ ] The block is on the client only (architecture §9.4). The server doesn't refuse other requests
      from a user who hasn't accepted yet.

**Delete account**

- [ ] **Delete account** opens a confirmation that says what will happen before anything is
      deleted, asks for the password, and has **Delete my account** (disabled until a password is
      typed) and **Cancel**.
- [ ] A wrong password → 400 `WRONG_PASSWORD`, counted by the `login` limiter. Nothing is deleted
      and the dialog stays open.
- [ ] With the right password, deleting follows §9.5 for what exists today:
  1. Set `deletingAt`. From that moment the user can't log in or use any session; login answers
     "Invalid email or password."
  2. Delete each trip the user owns, through `tripService`. The chat, AI and folder cleanups added
     there later then apply here automatically.
  3. Remove the user from trips shared with them. They are not added to `formerMembers`.
  4. Delete their auth tokens.
  5. Delete the user.
- [ ] Each step can be repeated without harm. Within the request, a step that fails is tried once
      more (decided 2026-12-11).
- [ ] When all steps are done → 200. The client clears the login token on this device, goes to the
      home page, and shows "Your account has been deleted." (Once the device draft exists, with
      trip editing, it is cleared too.)
- [ ] If a step still fails after its retry → 500 `ACCOUNT_DELETION_INCOMPLETE`. The user stays
      locked out (`deletingAt` is set). The client logs out and shows the "closed, but not fully
      removed" message (§5). The rest is finished by hand with a script (§7).
- [ ] Exception (decided 2026-12-14): if step 1 (setting `deletingAt`) still fails after its
      retry, nothing was changed. The answer is a plain 500 (`INTERNAL`, M43), not
      `ACCOUNT_DELETION_INCOMPLETE`, and the user isn't locked out.
- [ ] While deleting, the dialog shows "Deleting…" and can't be closed or submitted again.
- [ ] Later features add their steps from §9.5, and their warnings to the confirmation:
  - Stripe: cancel Plus at once (M31a); if Stripe fails, `deletingAt` is cleared and the user gets
    M42.
  - Sharing: "[n] shared trips" (M31a).
  - Chat: messages become "Deleted user"; `trip:deleted` reaches members (M21).
  - Ratings and folders: deleted.

## 4. Edge cases and errors

**Display name**

- Only spaces → saved as no name (`null`).
- More than 60 characters sent anyway (client bypassed) → 400. The client never shows the input
  back (NFR-S5).
- Two tabs save different names → the last save wins (no conflict check for a single field).
- A failed save → M43. The field keeps what was typed, so the user can press **Save** again.

**Terms modal**

- Reloading shows it again; another tab shows it too.
- A 401 while it's open logs out as usual.
- A failed **Continue** → M43 under the button; the modal stays.
- New users never see it (they tick the box at registration).
- Partners will tick the same box at Partner registration (with that feature).

**Delete account**

- An unverified user can delete. This is the way out of a typo in the email.
- A Partner (no trips) or an admin can delete. The admin flag goes with the account.
- An owner with trips that someone is editing right now → that member's next save gets M21 (404).
- The user is an editor or viewer in someone else's trip → removed from it. The trip stays for
  everyone else.
- Other tabs on this device, or other devices → their next request gets 401 and they log out as
  usual. Only the tab that deleted shows "Your account has been deleted."
- Double-click on **Delete my account** → the button is disabled; a second request would get 401
  anyway.
- A plain 500 (M43) on delete means nothing was deleted (step 1 failed, decided 2026-12-14):
  the dialog stays open, the user stays logged in and can try again.
- Network drops after the request was sent → the client can't know the result. It logs out and
  shows M43. Logging in then answers "Invalid email or password." if the deletion went through.
- Deletion incomplete (a step failed twice):
  - The user is logged out and locked out.
  - The same email gets `EMAIL_EXISTS` at registration, and Forgot password sends nothing, until
    the deletion is finished by hand.
  - Verification and reset links already sent don't work (`TOKEN_INVALID`).
- Too many wrong passwords → 429 `RATE_LIMITED` (shared `login` limiter) with the password reset
  spec's limiter message.
- Data that stays after deletion, as the Privacy Policy says: the anonymous search log and daily
  counts (no user ID); usage counters and search keys until midnight (they expire on their own);
  rate-limit windows (hashed keys, up to an hour).

**Screens**

- Mobile: the page is one column. The delete confirmation is a full-width dialog, and its buttons
  are at least 44 px high and stacked: **Delete my account** above **Cancel**.
- Keyboard: every control can be reached. The dialogs trap focus. In the delete dialog Esc and
  **Cancel** close it; when it closes, focus goes back to **Delete account**.
- The destructive button looks destructive (danger style) and says what it does; colour is never
  the only signal (NFR-A4).

## 5. Interface and copy

**`/account`:** title **New:** "Account".

- **"Profile":**
  - Email (read-only).
  - Email status **New:** "Email confirmed" / "Not confirmed yet" + **Resend verification email**.
  - Display name, with the hint **New:** "Shown to people in your shared trips. Up to 60
    characters." — **Save**. Saved **New:** "Saved."
- **"Password":** the change form (password reset spec).
- **"Delete account":**
  - Text **New:** "Permanently delete your account and everything in it."
  - Button **Delete account**.

**Navbar:** the display name, or **New:** "Account".

**Delete confirmation:**

- Title **New:** "Delete your account?"
- Text, user account **New:** "Your trips and everything in them will be deleted. This can't be
  undone."
- Text, Partner account (no trips) **New:** "Your account will be deleted. This can't be undone."
- Field Password — buttons **Delete my account** / **Cancel**.
- While deleting, the button reads **New:** "Deleting…".
- Later, M31a and M31b replace or add to this text where they apply.

**Afterwards:**

- Deleted **New:** "Your account has been deleted."
- Deletion incomplete **New:** "Your account has been closed, but we couldn't remove all of its
  data yet. It will be removed soon."
- `WRONG_PASSWORD`: the password reset spec's "Your current password is wrong." This is the same
  code, and the dialog asks for the current password, so one text fits both.

**Terms modal:** part 1 §6.9, word for word.

## 6. Out of scope

- Changing the email address.
- Billing and Plus management (Stripe feature, billing page).
- Data export, or requests for access or correction (before launch, NFR-G3).
- Showing the plan or usage on this page.
- Undoing a deletion, or a grace period before it.
- An automatic job to finish incomplete deletions (decided 2026-12-11: finished by hand).
- Server-side blocking of users who haven't accepted the terms.

## 7. Technical plan

**Server**

- **`routes/account.routes.js`**, mounted at `/api/account`; every route: `tripLimiter` →
  `verifyJWT`:
  - `PATCH /account { displayName?, termsAccepted? }`: validator: at least one of the two;
    `displayName` a string, trimmed, ≤ 60, no control characters (`/[\u0000-\u001f\u007f]/`),
    empty → `null`; `termsAccepted` only the boolean `true`. Other fields ignored (explicit pick).
    `termsAcceptedAt` is set with `updateOne({ _id, termsAcceptedAt: null }, …)`, so it never
    changes once set. Both writes also need `deletingAt: null` (a user being deleted → 401
    `USER_NOT_FOUND`). Returns `{ user }` from `utils/publicUser.js`, the safe fields shared with
    register, login and `/me`.
  - `POST /account/password` (password reset spec).
  - `DELETE /account { password }`: `loginLimiter` **after** `verifyJWT` (the same instance as on
    `/auth/login`, shared counter), validator (`password` a non-empty string, no length rule),
    then `checkPassword`; wrong → 400 `WRONG_PASSWORD`. Success → `200 {}`.
- **`tripService`:** one private delete path (`findOneAndDelete` by `_id` + `owner`, then release
  the trip counter) shared by `remove({ ctx })` and the new **`removeAllOwned(userId)`**, so later
  cascades (chat, AI messages, folders) live in one place. `removeAllOwned` reads the owned trips
  again on each call and skips a trip already gone, so a retry finishes what is left.
- **`tripService.create` guard:** the reservation filter has `deletingAt: null`, so a request
  authenticated just before the deletion can't save a trip after the owned trips were swept. A
  user being deleted (or already gone) → 401 `USER_NOT_FOUND`.
- **`services/accountService.js#deleteAccount(userId)`:**
  1. `updateOne({ _id, deletingAt: null }, { $set: { deletingAt: now } })`, so an earlier date
     is kept.
  2. `tripService.removeAllOwned(userId)`.
  3. `Trip.updateMany({ 'members.user': id, owner: { $ne: id } }, { $pull: { members: { user: id }
     } })`. This is a membership change, not an access decision, which architecture §13.3 allows
     for `accountService` (it is in the Trip guard test's list).
  4. `utils/authTokens.js#revokeAllForUser(id)` (auth tokens only through `authTokens.js`).
  5. `User.deleteOne({ _id: id })`.
  - Each step runs at most twice. A step that fails twice logs one line, `[account] deletion
    incomplete step=<name>` (no email or ID), and throws 500 `ACCOUNT_DELETION_INCOMPLETE`.
  - Exception (decided 2026-12-14): step 1 failing twice has changed nothing, so its own error is
    thrown (500 `INTERNAL`, M43) and nothing is logged by `accountService`.
- **`scripts/finish-deletions.js`:** finds users with `deletingAt` set and reruns `deleteAccount`.
  Dry run by default (prints the count only), `--apply` to change data, like the migration script.
  Run by hand. Prints counts only (to finish, finished, still incomplete; exit code 1 while any is
  incomplete). Prerequisite: `migrate-2026-12-model.js --apply` has run, because deletion finds
  trips by `owner` and `members.user` only (decided 2026-12-13).
- **New code** `ACCOUNT_DELETION_INCOMPLETE` (500; the error handler keeps our code on 5xx).
  `WRONG_PASSWORD` comes from the password reset spec.
- `/me` already returns `needsTerms`.

**Client**

- `AccountPage` (`/account`, behind `ProtectedRoute`) replaces `ProfilePage`; `/profile` redirects
  to `/account`.
- `TermsModal` in `RootLayout`, shown when `user.needsTerms`, skipped on `/privacy`; focus trap,
  no close on Esc or outside click.
- `DeleteAccountDialog`: password field, danger button, focus returns to the trigger.
- Navbar: the display name or "Account", truncated.
- `AuthContext`: `updateUser(user)` after saving, `logout()` after deletion.
- `api/account.js`: `updateAccount`, `deleteAccount`.

**Texts**

- Every **New** text in §5 goes into architecture part 1 §6.11 and `messages.js` (word-for-word
  test); `errorMessage` gets `ACCOUNT_DELETION_INCOMPLETE` and the delete context.

**Docs**

- Architecture §21 (`ACCOUNT_DELETION_INCOMPLETE`), part 1 §6.11; audit §8 Group 5 ("replace the
  ProfilePage stub") marked fixed.

## 8. How to test

**Server**

- Display name: set, trimmed, spaces only → null, cleared, 60 and 61 characters, a line break
  (400), emoji.
- `termsAccepted: true` sets `termsAcceptedAt` once (a second call keeps the date); `false` → 400;
  an empty body → 400.
- Delete with a wrong password → 400, counted by the `login` limiter; nothing changed.
- Delete with the right password, then check:
  - The user's JWT is rejected and login says "Invalid email or password."
  - Owned trips are gone, through `tripService`.
  - The user is no longer a member of shared trips, and those trips still exist.
  - Auth tokens are gone; the user document is gone.
  - The email can register again.
- A step that fails once is retried and the deletion completes. A step that fails twice → 500
  `ACCOUNT_DELETION_INCOMPLETE` with `deletingAt` still set; `finish-deletions.js --apply` then
  completes it, and a second run changes nothing.

**Client**

- The modal blocks until ticked, can't be closed with Esc or outside clicks, and isn't shown on
  `/privacy`.
- The delete button stays disabled without a password; the dialog can't be closed while deleting.
- After deletion the token is gone from storage.
- Messages map.

**By hand**

- A migrated MVP account sees the modal once; a fresh account doesn't.
- Delete an account that owns a trip and is a member of another (two browsers): the other trip
  stays for its owner.
- 320 px, keyboard only.

## 9. Progress log

- 2026-12-14: server part done on `feature/accounts`:
  - `PATCH /account` (display name, terms once); `utils/publicUser.js` shared with the auth
    controller.
  - `DELETE /account` with the shared `login` limiter; `services/accountService.js#deleteAccount`
    (five steps, each retried once, `ACCOUNT_DELETION_INCOMPLETE`); `tripService.removeAllOwned`
    and one shared delete path; `tripService.create` refuses an account being deleted;
    `authTokens.revokeAllForUser`.
  - Step 1 failing twice answers a plain 500 (M43) and changes nothing (decided 2026-12-14).
  - `scripts/finish-deletions.js` (dry run, `--apply`).
  - Tests: `test/api.account.test.js`, `test/accountService.test.js`,
    `test/api.deleteAccount.test.js`, `test/finishDeletions.test.js`.
- 2026-12-14: client part done (PR 2): `/account` (Profile with email status, resend and display
  name; Password with the change form; Delete account), `/profile` redirects there; the navbar links
  to it with the display name or "Account", truncated. `TermsModal` in `RootLayout` (skipped on
  `/privacy`) and `DeleteAccountDialog`, both on `components/ui/Dialog` (a modal `<dialog>`: the
  page behind is inert, focus stays inside, an outside click does nothing; Esc does nothing in the
  terms modal and closes the delete dialog unless it is deleting). A `danger` button variant.
  After a deletion the home page shows the result (`lib/account.js#deleteOutcome`). Texts in part
  1 §6.11 and `messages.js`; tests in `test/account.test.js`. `pages/ProfilePage.jsx` deleted;
  audit §8 Group 5 ("replace the ProfilePage stub") marked fixed.
- 2026-12-16: the AI cleanup is built by `feature/ai-assistant`: deleting a trip deletes its AI messages through `tripService`, and account deletion keeps the user's questions in others' trips as "Deleted user".
- 2026-12-16: ratings are built by `feature/ratings`: account deletion deletes the user's ratings (the `ratings` step, retried like the others).
- 2026-12-17: Featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`): a Partner's deletion has no extra step and M31b is removed.
