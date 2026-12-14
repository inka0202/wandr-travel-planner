# Trip draft through login and registration

**Status:** in progress
**Priority:** Protect (UC-1, the path from first search to first saved trip)
**Risk level:** light (client only, no server or data-model change)
**Uses shared modules:** none (saving still goes through `POST /trips`, so `tripService.create` and
the plan limits apply unchanged)

## 1. Goal

**For the user:** a guest picks attractions, selects "Save trip", and has to log in or register
first, and a new account must confirm its email before it can save. Today the picks are lost on
the way (audit §6). After this feature they come back with the user, and the trip is saved without
searching again.

**For the business:** registration is the moment new users drop out. Losing the picks there throws
away the work that made them want an account.

## 2. Use cases

- **UC-1** Alternative Courses 1.1–1.2 and exception E1 (2b): the draft trip through login,
  registration and verification.
- **architecture.md** §1.2 ("Keep an unsaved draft on the device": guest ✓ 1 per device,
  unverified ✓ until verified, Free / Plus / Partner —; unchanged), §3.4 (search counting), §6
  (messages).
- **audit.md** §6 and §7 item 16; §8 Group 5 items this feature takes over (listed in §7).
- Split out of the trip-editing spec v2 (decided 2026-12-14), so it ships first.

**Decisions (2026-12-14):**

| #   | Decision                                                                                                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Starting a **new search** (a search page for a different place or dates than the draft's) deletes the draft at once. Same place and dates keep it. The draft is for the way through login and verification, not for browsing.                                  |
| D2  | **Logging out** deletes the draft, so the next person on a shared device doesn't get it. A token that expires on its own doesn't delete it.                                                                                                                     |
| D3  | One draft per device, no expiry. It holds only public place data (destination, dates, attraction names and coordinates), never account data.                                                                                                                    |
| D4  | While a draft exists, Home and My Trips show a **resume banner** with **Continue** (opens the draft's search page) and **Discard**.                                                                                                                              |
| D5  | After a failed automatic save, the attractions load as a **normal search**. Searches count once per person (account, or guest IP) + place + dates + day (architecture §3.4, decision 0004). So an unverified user back on their own draft the same day → no new count; after a guest logs in or registers → counts once, against the account. |
| D6  | **Who keeps the draft follows architecture §1.2:** guests and unverified users. A verified user's draft is used once: the automatic save reads it and deletes it, whatever the result; after a failure the likes stay on the open page only.                    |

## 3. Acceptance criteria

**Keeping the draft**

- [ ] When a guest selects **"Save trip"**, the destination, dates and liked attractions are stored
      on the device as the one draft, and "Log in to save your trip" appears with **Log in** and
      **Register**.
- [ ] When an unverified user selects "Save trip", M9 appears with "Resend verification email" and
      the draft is stored, so it survives closing the tab until they are verified (UC-1 E1 2b).
- [ ] A verified user never gets a stored draft from their own "Save trip" (D6).
- [ ] A saved trip deletes the draft. A new search deletes the draft (D1). Logging out deletes the
      draft (D2).

**Returning after login or registration**

- [ ] The Login ↔ Register links (and "Log in instead" on `EMAIL_EXISTS`) keep `?next=`, so
      switching between the two pages still returns the user to the search. `next` is still made
      safe only through `safeNext` when it is used.
- [ ] A **verified** user who opens the draft's search page (after login, or through "Continue")
      gets the trip saved automatically from the draft. It is titled with the destination name, as
      a normal save. The automatic save itself never calls `/attractions`.
- [ ] While it runs, the page shows "Saving your trip…" instead of the results, so it doesn't look
      frozen.
- [ ] If it succeeds, the user lands on the saved trip, as after a normal save.
- [ ] If it fails, the draft is deleted (D6). The page shows the error (M4 / M5 / M8 with
      "Upgrade to Wandr Plus" once Stripe exists; M18; "Connection failed…"; "Too many
      requests…"; M43), keeps the likes on the open page, and loads the attractions as a normal
      search (D5). "Save trip" works from there as usual.
- [ ] An **unverified** user who opens the draft's search page sees the likes restored and M9
      with "Resend verification email"; no save is sent, so nothing repeats. Once they are
      verified, opening the page (or "Continue") saves automatically.
- [ ] If the draft's start date has passed, nothing is saved, the draft is deleted, "Save trip" is
      disabled and the page shows "The dates of this trip have passed. Search again with new
      dates."

**Resume banner (D4)**

- [ ] While a draft exists, Home and My Trips show "You have an unsaved trip to [destination]."
      with **Continue** and **Discard**.
- [ ] **Continue** opens the draft's search page (saved automatically for a verified user, M9 for
      an unverified one).
- [ ] **Discard** deletes the draft and hides the banner.

**New search while results load**

- [ ] When a new search starts, the liked attractions are cleared and "Save trip" is disabled until
      the new results have loaded, so one destination's picks can't be saved under another (audit
      Group 5).

## 4. Edge cases and errors

| Case                                                       | What happens                                                                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Empty data:** guest saves with no liked attractions      | Draft stored with 0 attractions; after login the trip is saved with none (as today).                                                                                 |
| **Draft in storage is broken** (edited by hand, old shape) | Ignored and deleted; the page works as a normal search.                                                                                                              |
| **Storage unavailable** (private mode, quota full)         | Works as today: login, then the user selects "Save trip" again. No error shown for the storage itself.                                                               |
| **Network error on the automatic save**                    | "Connection failed. Check your internet and try again."; draft deleted (D6), likes stay on the page; "Save trip" retries.                                           |
| **Server error (5xx)**                                     | M43; as above.                                                                                                                                                       |
| **Trips burst limit** (200 / 15 min)                       | "Too many requests. Try again in 15 minutes."; as above.                                                                                                            |
| **Free limit reached** after login                         | M4 / M5 / M8 once; draft deleted, likes stay on the page, so the user can delete a trip and select "Save trip". No repeated save on reload or a later visit.       |
| **Partner account** logs in with a draft                   | M18 ("Partner accounts can't save trips"); draft deleted.                                                                                                            |
| **Unverified Partner** with a draft                        | M9 first (unverified is checked before Partner); after confirming the email, the automatic save gets M18 and the draft is deleted.                                  |
| **Draft's dates have passed**                              | Passed-dates message; "Save trip" disabled; draft deleted (a new search would delete it anyway, D1).                                                                 |
| **Guest search limit hit, then registers**                 | The new account starts its own count (architecture §3.4); the automatic save needs no search.                                                                        |
| **Two tabs**                                               | One draft per device: the last "Save trip" wins. A trip saved in one tab deletes the draft, but the other tab still shows its likes, and "Save trip" there saves a second trip. Accepted: rare, and the user can delete it. |
| **Shared device**                                          | Logging out deletes the draft (D2). Someone who logs in after a guest on the same device gets that guest's draft.                                                    |
| **Mobile screen**                                          | The "Log in to save your trip" prompt sits under "Save trip" and doesn't push the header past two lines; links ≥ 44 px.                                             |
| **Global budget / provider down**                          | Doesn't affect the automatic save (no provider call). The normal search after a failed save shows M35 / M35a as today.                                              |
| **Plan downgraded / no access**                            | Not applicable: the draft is a new trip, saved under the limits of `tripService.create`.                                                                             |

## 5. Interface and copy

- **Search page, guest selects "Save trip":** under the button, "Log in to save your trip" with
  **Log in** and **Register** links (both carry `next`). No automatic redirect to `/login`.
- **Search page, new results loading:** liked attractions cleared, **Save trip** disabled.
- **Search page, automatic save running:** "Saving your trip…" in place of the results.
- **Search page, draft's dates have passed:** the passed-dates message under "Save trip" (disabled).
- **Login and Register pages:** unchanged, except that the links between them keep `next`.
- **Home and My Trips, while a draft exists:** a banner above the page content, "You have an
  unsaved trip to [destination]." — **Continue** / **Discard**. On mobile the two buttons sit
  under the text, each ≥ 44 px.

**Messages:** reused word for word: M4, M5, M8, M9, M18, M43, "Resend verification email",
"Connection failed. Check your internet and try again.", "Too many requests. Try again in 15
minutes.". From UC-1 1.1: "Log in to save your trip" (not in architecture §6 yet: added in this
feature, §6.1, source UC-1 1.1).

New (**New**, to be added to architecture §6.1 and `messages.js`):

| ID  | When                      | Text                                                                    |
| --- | ------------------------- | ----------------------------------------------------------------------- |
| —   | Resume banner (D4)        | You have an unsaved trip to [destination]. — **Continue** / **Discard** |
| —   | Automatic save running    | Saving your trip…                                                       |
| —   | Draft's dates have passed | The dates of this trip have passed. Search again with new dates.        |

## 6. Out of scope (what we are NOT doing now)

- Keeping an unsaved **edit** of a saved trip (trip-editing spec).
- Drafts for verified users (architecture §1.2), more than one draft per device, drafts synced to
  the account, or an expiry.
- Search counting itself (`feature/search-limits`).
- The "Upgrade to Wandr Plus" button (needs Stripe).

## 7. Technical plan

**Client only.** No server, API or data-model change. Architecture §1.2 is unchanged.

- **`lib/tripDraft.js`** (pure, no `@/` imports, so `node --test` can load it): `readDraft()`,
  `writeDraft({ query, attractions })`, `clearDraft()`, `draftMatches(draft, query)`. Key
  `TRIP_DRAFT_KEY = 'wandr_trip_draft'` in `lib/constants.js`. Shape
  `{ v: 1, query: { name, country, lat, lng, tz, start, end }, attractions: [{ xid, name, kind, latitude, longitude }], savedAt }`.
  `readDraft` checks the version and the shape and deletes anything else; every storage call is in
  a `try` (private mode, quota). Matching compares name, lat, lng, start and end.
- **`SearchResultsPage`:**
  - Rendered with `key={location.search}`, so a new search remounts it: liked attractions and old
    results are gone at once (audit: Save trip during loading). "Save trip" is also disabled while
    `attractionsState.isLoading`.
  - Liked attractions become a `Map<xid, attraction>` instead of a `Set` of ids filtered against
    the current results, so the payload never depends on which results are loaded.
  - On mount: a draft for another place or dates → `clearDraft()` (D1). A matching draft:
    - start date passed (`lib/tripDates.js`) → `clearDraft()`, passed-dates message;
    - guest → likes restored;
    - unverified (`user.emailVerified` false) → likes restored, M9 + Resend, no request;
    - verified → `clearDraft()` first (so nothing can repeat, D6), then the automatic save, with
      the attractions fetch `skip`ped until it fails.
  - "Save trip": guest → `writeDraft`, login prompt; logged in → `POST /trips`; success →
    `clearDraft()`; `EMAIL_NOT_VERIFIED` → `writeDraft` (D6).
  - The save payload goes through one helper shared by the manual and automatic save.
- **Login / Register:** a small helper in `lib/safeRedirect.js`, `withNext(path, search)`, copies
  the raw `next` to the other page's link; `safeNext` still runs at submit (`useAuthSubmit`).
- **`AuthContext.logout`:** calls `clearDraft()` (D2). The `auth:expired` path doesn't.
- **`components/trips/DraftBanner.jsx`** on `HomePage` and `DashboardPage`: reads the draft on
  mount; Continue → `navigate('/search?' + query)`; Discard → `clearDraft()`.
- **Copy:** "Log in to save your trip", the resume banner, "Saving your trip…" and the
  passed-dates message into architecture §6.1 and `messages.js`.
- **Docs:** requirements §6 data table, a row for the draft (device storage, public place data,
  until saved, replaced or logged out).

**Audit Group 5 items this feature takes over** (mark "Fixed by `feature/trip-draft`" when they
land): keeping favourites through the login redirect (§6, §7 item 16); Login ↔ Register links
drop `?next=`; "Save trip" during a new search's loading saves the previous destination's
favourites.

## 8. How to test

**Client (node:test + jsdom):**

- `tripDraft`: write → read round trip; broken JSON, wrong version and wrong shape → `null` and
  deleted; storage that throws → no crash; `draftMatches` for same / other place / other dates.
- `withNext`: keeps `next` raw; no `next` → plain path.
- Draft lifecycle as a hook test (`renderHook`): new search deletes a non-matching draft; logout
  deletes it; a saved trip deletes it; a verified user's draft is deleted before the save; an
  unverified user's draft is kept and no request is sent; passed dates delete it.

**Manual (live site):**

1. Guest: like 3 attractions → Save trip → Register → Login link → Register link (still returns)
   → register → M9, likes still shown, no save request → close the tab → verify → Home banner →
   Continue → "Saving your trip…" → saved with the 3 attractions.
2. Guest → Save trip → Log in (verified) → "Saving your trip…" → trip saved, titled with the
   destination; the Network tab shows no `/attractions` call before the save.
3. Free user at the limit, as a guest → Save trip → Log in → M5 once, likes on the page, results
   load; reload → no second save, no banner.
4. Start a new search and press Save trip while it loads → disabled; old likes gone.
5. Log out with a draft → log in as someone else → no draft.
6. Guest with a draft → Home banner → Discard → banner gone.
7. A draft whose dates have passed → passed-dates message, Save trip disabled, banner gone after.
8. Mobile 375 px and 320 px: login prompt under Save trip, banner, header height, link sizes.

## 9. Progress log

- 2026-12-14: Split from the trip-editing spec.
- 2026-12-14: Client implemented: `lib/tripDraft.js` (storage, matching, the draft decision as a
  pure `draftAction`), `SearchResultsPage` (remount per search, likes by `xid`, automatic save,
  login prompt), `withNext` on the Login ↔ Register links, logout deletes the draft,
  `DraftBanner` on Home and My Trips, copy in architecture §6.1, requirements §6.2 row, audit
  items marked. Tests: `tripDraft.test.js`, `withNext`, messages.
