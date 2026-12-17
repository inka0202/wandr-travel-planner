# Attraction ratings

**Status:** done.
**Priority:** Medium
**Risk level:** light
**Uses shared modules:** PLANS (`LIMITS.reviewMaxChars`, `ratingMin`, `ratingMax`, a new `BURST.ratings`); the account-type guards `requireVerified` and `requireAccountType` (architecture §13.2, built in this feature). Not quotaService (no external service, §4), not `can()` (ratings are checked by account type, not by trip), not emailService, not the Stripe webhook.

**Not built yet, not built here:** Sponsored placements and offline support (PWA). Criteria marked **[once Placements]** and **[once PWA]** apply when those exist.

## 1. Goal

Travellers choose between dozens of OpenTripMap attractions that have no quality signal. Ratings from other Wandr users show which places are worth the visit, let the list be sorted by quality, and feed the AI assistant (`getRatings`, "Show the best-rated places") and the destination comparison (average rating of saved attractions, brief 3.11). For the business, ratings are Wandr's own content: it is the only data that doesn't come from a free provider, and it gives users a reason to come back after the trip.

## 2. Use cases

- Brief §3.5 Attraction ratings (after decision B10: no reporting or moderation).
- UC-1 (search): the destination view shows ratings from the Ratings datastore next to each attraction and in the map popup.
- Brief §3.6 AI assistant: suggestion cards show "★ [avg] · [n] ratings" (architecture §6.16); the model reads ratings through `getRatings`. These are the AI spec's **[once Ratings]** items, built here.
- Brief §3.11 comparison: uses the same averages (built in that feature, not here).
- Architecture §1.2: who can see and who can rate.

**Who can do what**

| Account type | See averages and reviews | Rate, edit, delete own rating |
| ------------ | ------------------------ | ----------------------------- |
| Guest        | ✓                        | — login prompt (M72)          |
| Unverified   | ✓                        | — M10                         |
| Free, Plus   | ✓                        | ✓ (same on both plans)        |
| Partner      | ✓                        | — (no Rate button)            |
| Admin        | ✓                        | as own plan; no extra powers  |

Trip role doesn't matter: an owner, editor or viewer of a shared trip rates as their own account type, even when the trip is frozen or read-only. A link visitor on the public page sees averages only.

**Where**

| Place                            | Average + count               | Reviews panel | Rate |
| -------------------------------- | ----------------------------- | ------------- | ---- |
| Search page: attraction list     | ✓                             | ✓             | ✓    |
| Search page: map popup           | ✓                             | ✓             | ✓    |
| Trip page: attraction list       | ✓                             | ✓             | ✓    |
| Trip page: map popup             | ✓                             | ✓             | ✓    |
| Public link page: list and popup | ✓ (C16 widened, 2026-12-16)   | —             | —    |
| AI suggestion cards              | ✓ (nothing when unrated, AI3) | —             | —    |

The trip page shows ratings in its read-only view; the editor (**Edit**) shows none.

## 3. Acceptance criteria

**Showing ratings**

- [ ] When an attraction has ratings, then the list row and the map popup show "★ [avg] · [n] ratings" ("1 rating" for one), the average rounded to one decimal.
- [ ] When an attraction has no ratings, then they show "No ratings yet".
- [ ] When a user saves, edits or deletes a rating, then the average and count they see update at once, without a new search, and the next load for anyone shows the new values (averages are not cached, architecture §9.2).
- [ ] Ratings belong to the attraction's OpenTripMap `xid`, so the same place shows the same ratings in every search, trip and AI card.
- [ ] The trip page shows ratings for every saved attraction, in the list and the map popup.
- [ ] The public link page shows only the average and count, as plain text (no reviews panel, no Rate). Architecture C16 is updated to allow it.

**AI assistant (the AI spec's [once Ratings] items)**

- [ ] Suggestion cards show "★ [avg] · [n] ratings" ("1 rating" for one) and nothing when the place is unrated (AI3).
- [ ] The model has a `getRatings` tool and uses it when the user asks for good or best-rated places; it never makes up a rating.

**Reviews panel**

- [ ] When the user selects the rating line (or "No ratings yet"), then a Reviews panel opens: a side panel on desktop, a bottom sheet on mobile.
- [ ] The panel shows the attraction name, the average and count, then the user's own rating pinned at the top (if they have one), then other reviews newest first, 20 at a time with **Show more**.
- [ ] The list shows only ratings that have review text; ratings with stars only count in the average and the count but don't appear as entries.
- [ ] Each review shows the author's current display name (or "A Wandr user" if they have none), the stars, the date it was first written (en-US, device time zone, e.g. "Dec 14, 2026") and "(edited)" if its stars or text were changed after that. Editing doesn't move a review up the list.
- [ ] Review text is shown as plain text: line breaks kept, no links or HTML rendered.

**Rating**

- [ ] When a verified Free or Plus user selects **Rate**, then the rating form opens with 5 stars and an optional review field.
- [ ] When they select 1–5 stars and **Save**, then the rating is saved; a review is optional.
- [ ] A review without stars can't be saved: **Save** stays disabled until stars are chosen, and a server rejection (`RATING_STARS_INVALID`) shows M68.
- [ ] The review counter shows "[n] / 500" from 450 characters; over 500, **Save** is disabled and M68a shows (also on a server `REVIEW_TOO_LONG`). Leading and trailing spaces are trimmed; a review of only spaces is saved as no review. Limits come from `/me` `plan.fixed`, never hard-coded.
- [ ] When the user already has a rating, then the button reads "Your rating: ★ [n]" and opens the same form filled in; **Save** replaces their rating (one rating per user per attraction).
- [ ] When the user selects **Delete rating** and confirms (M69), then stars and review are removed together and the average updates.
- [ ] After saving or deleting, a toast shows "Rating saved" or "Rating deleted".

**Access**

- [ ] When a guest selects **Rate**, then M72 shows with **Log in** / **Register**; after login or registration they return to the same search or trip page (through `safeNext`), and the form is not opened by itself.
- [ ] When an unverified user selects **Rate**, then M10 shows with **Resend verification email**.
- [ ] Partner accounts see no **Rate** button; a direct request is refused by the server (403 `PARTNER_NO_RATINGS`).
- [ ] Every rule is enforced on the server; the client only hides buttons.

**Sorting**

- [ ] The search page attraction list has a sort control: **Default** (today's order) and **Rating**.
- [ ] Sort by **Rating** orders by average (high to low), then by number of ratings (more first); unrated attractions go last, in their default order.
- [ ] **[once Placements]** Sponsored placements stay pinned on top in both orders (brief 3.8).
- [ ] Sorting reorders only the attractions already loaded: it never starts a new search and never counts against the daily search limit.
- [ ] The trip page list keeps the user's own order (no sort control there).

## 4. Edge cases and errors

| Case | Behaviour |
| --- | --- |
| **Empty data:** no ratings | "No ratings yet"; panel shows "No reviews yet. Be the first to rate this place." (guests see the same text) |
| **Ratings but no reviews** | Panel shows the average and count, then the empty text above |
| **Network error (no response)** on save or delete | "Connection failed. Check your internet and try again."; form stays open with the user's input |
| **[once PWA] Offline** | **Save** and **Delete rating** show M71 instead of sending; averages already loaded stay visible. Until then an offline save is a network error (row above) |
| **Reviews can't load** | M70 with **Try again** inside the panel; the rest of the page works |
| **Averages can't load** (trip page, public page, AI cards) | Rating lines are left out; the rest of the page works. No message |
| **Server error (5xx)** | M43; form keeps its input |
| **Invalid input:** no stars, more than 500 characters, rating outside 1–5 | Client blocks it (M68, M68a); server rejects it with `RATING_STARS_INVALID` (M68) or `REVIEW_TOO_LONG` (M68a); a bad `xid` is `VALIDATION_ERROR` (M43) |
| **Burst limit** (`trips` limiter on writes, 200 / 15 min; `ratings` limiter on reads, 120 / 15 min) | Existing "Too many requests. Try again in 15 minutes."; form keeps its input |
| **Same rating edited in two tabs** | Last save wins; each tab shows the saved value after its own save. No conflict message |
| **Rating deleted in one tab, then saved in another** | The save creates the rating again (one per user still holds) |
| **Two saves at once (double click)** | Still one rating per user per attraction (unique index) |
| **Saving the same stars and text again** | Saved; it doesn't get "(edited)" |
| **Guest logs in to rate from the search page** | Returns to the same search; attractions liked before logging in are not kept (page state, as with any navigation today). Accepted |
| **Mobile screen** (320–375 px) | Reviews panel and form as bottom sheets; star targets ≥ 44 px; Save/Cancel visible above the keyboard; sort control doesn't wrap the list header |
| **Accessibility** | Stars are a radio group "Your rating" with labels "1 star" … "5 stars", keyboard-operable; the average has a text alternative ("Rated 4.3 out of 5 from 12 ratings", "… from 1 rating") |
| **No access: guest / unverified / Partner** | M72 / M10 / no button (§3) |
| **Shared trip: viewer, frozen trip, trip over the Free limit** | Rating still works: it's not a trip edit |
| **Plan limit reached** | None: ratings have no per-plan limit. A user at the daily search limit can still rate from loaded results and from the trip page |
| **Plan downgraded (Plus → Free)** | Nothing changes: rating is the same on both plans, existing ratings stay |
| **Global daily budget used up (OpenTripMap)** | New searches show M35a, so no list to rate from; ratings on loaded results and on the trip page (saved attractions) still work, because ratings use only the database |
| **Author renames themselves** | Their reviews show the new name (resolved on read) |
| **Author deletes their account** | Their ratings are deleted (architecture §9.5); averages and counts drop |
| **Attraction that OpenTripMap no longer returns** | Its ratings stay, shown wherever the `xid` appears (e.g. a saved trip) |
| **Very long single word or emoji in a review** | Wraps inside the panel, no horizontal scroll |
| **Offensive review** | Stays until its author deletes it (no moderation, decision B10). Accepted risk |

## 5. Interface and copy

### 5.1 Attraction list row, map popup, trip page row

- Rating line (button opening the Reviews panel): **★ [avg] · [n] ratings** / **★ [avg] · 1 rating** / **No ratings yet**. On the public link page it is plain text.
- Accessible name of the rating line: "Rated [avg] out of 5 from [n] ratings. Show reviews" ("from 1 rating" for one) / "No ratings yet. Show reviews".
- Action: **Rate** (no own rating) or **Your rating: ★ [n]** (has one). Hidden for Partners and on the public link page.
- Search page list header: "Sort by" — **Default** · **Rating**.

### 5.2 Reviews panel

- Title: [Attraction name]; under it the rating line.
- Own rating block: "Your rating" — stars, review, **Edit** · **Delete rating**.
- Review entry: [Name] · ★★★★☆ · [date] · (edited).
- **Show more** (loads 20 more).
- Empty: "No reviews yet. Be the first to rate this place."
- Close button: **Close**.

### 5.3 Rating form (dialog; bottom sheet on mobile)

- Title: **Rate [attraction name]**.
- Stars: group "Your rating"; labels "1 star" … "5 stars".
- Review: label "Review (optional)", placeholder "What should other travellers know?", counter "[n] / 500" from 450.
- Buttons: **Save** (Saving… while saving) · **Cancel**; when editing, also **Delete rating**.
- Toasts: "Rating saved" · "Rating deleted".

### 5.4 Messages

Reused word for word: M10, M43, "Resend verification email", "Connection failed. Check your internet and try again.", "Too many requests. Try again in 15 minutes.", "A Wandr user", and the AI card rating "★ [avg] · [n] ratings" (§6.16).

New (**New**, please review; to be added to architecture §6 as §6.17 and to `messages.js` in the same commit; M68+ follows the last ID, M67):

| ID | When | Text |
| --- | --- | --- |
| M68 | Save without stars (`RATING_STARS_INVALID`) | Choose from 1 to 5 stars |
| M68a | Review too long (`REVIEW_TOO_LONG`) | Reviews can be up to [n] characters |
| M69 | Delete confirmation: **Delete your rating?** — **Delete** / **Cancel** | Your stars and review will be removed. |
| M70 | Reviews can't load — **Try again** | Couldn't load reviews. |
| M71 | **[once PWA]** Save or delete while offline | You're offline. Try again when you're back online. |
| M72 | Guest selects Rate — **Log in** / **Register** | Log in to rate this place |
| — | No ratings | No ratings yet |
| — | Empty reviews panel | No reviews yet. Be the first to rate this place. |
| — | Toasts | Rating saved · Rating deleted |
| — | Edited label | (edited) |

## 6. Out of scope (what we are NOT doing now)

- Reporting reviews, admin hiding or deleting reviews, automatic content filters (decision B10).
- Replies to reviews, likes or "helpful" votes, photos in reviews.
- Rating trips, the AI assistant's answers, or other users.
- Checking that the user visited the place.
- Sorting or filtering reviews inside the panel (only newest first).
- Sorting the trip page list or the public link page by rating; filtering the search list by minimum rating.
- Ratings in emails or push notifications.
- Importing ratings from OpenTripMap or other sources.
- Rating from the public link page or from AI suggestion cards; reviews on the public link page.
- Keeping a guest's liked attractions across the login they take to rate.
- The comparison's average rating (built with the comparison feature, using the same data).

## 7. Technical plan

Delivered as one branch, two PRs: **server** first; **client** after the server is live on Render. The server PR is additive for the deployed client: new routes under `/ratings`, a new `rating` field on each `/attractions` item, a `getRatings` tool the client never sees, and new `plan.fixed` keys the old client ignores.

**Dependencies.** None.

**Data.** New `Rating` model and its indexes (listed in the PR, added to the sync-indexes `MODELS` list). No migration: there are no ratings yet. On production the user runs `npm run indexes` (dry run), then `-- --apply`.

**Config.** No new env variables.

### 7.1 What already exists

- LIMITS `reviewMaxChars` (500), `ratingMin` (1), `ratingMax` (5), `attractionsPerTrip` (50), all already in `/me` `plan.fixed`. `BURST.trips` (200 / 15 min) already lists `/ratings` writes in architecture §12.
- `User.accountType` (`user` | `partner`), `isAdmin`, `displayName`; `utils/plan.js#planKeyOf` gives `unverified` and `partner`.
- `EMAIL_NOT_VERIFIED` is mapped to M10 for `{ on: 'rating' }` in `messages.js`; M10, M43, `RATE_LIMITED`, `CONNECTION_ERROR`, `RESEND_VERIFICATION`, `OWNER_NO_NAME` ("A Wandr user") exist.
- `accountService` STEPS reserve a place for ratings; `attractionsLookup.nearby` serves `/attractions` and the assistant from one cache.
- Client: `ui/Dialog`, `ui/ConfirmDialog`, `ui/Toast`, `components/auth/ResendVerification`, `lib/safeRedirect.js#safeNext`, `hooks/useFetch`, `hooks/useOnline` (for M71 later), `TripMap` with `Popup`, `components/attractions/AttractionCard`, `components/trips/AttractionList`, `components/assistant/SuggestionCards`.

### 7.2 Server

**Limits (`config/plans.js`).** New LIMITS: `reviewCounterFromChars: 450`, `reviewsPageSize: 20`; `reviewCounterFromChars` goes into `/me` `plan.fixed` (`UI_LIMITS`). `/ratings/summary` takes at most `attractionsPerTrip` xids. New `BURST.ratings: { limit: 120, windowMs: 15 * MINUTE }` (per IP, reads).

**Model (`models/Rating.js`).** `user` (ObjectId, required), `xid` (string, trimmed, 1–64), `rating` (integer, `ratingMin`–`ratingMax`), `review` (string, trimmed, ≤ `reviewMaxChars`; empty → not stored), `editedAt` (Date | null), `createdAt` / `updatedAt` (timestamps). "(edited)" reads `editedAt`, never `updatedAt`, which changes on every write. Indexes: `{ xid: 1, user: 1 }` unique; `{ user: 1 }` (account deletion); `{ xid: 1, _id: -1 }` partial on `review: { $type: 'string' }` (reviews panel paging; an edit keeps `_id`, so the order is by first save). Only `services/ratingService.js` imports it (guard test like `tripModelGuard`).

**Input (`utils/ratingInput.js`,** pure). `checkRatingInput({ rating, review })` → `{ rating, review }` trimmed, or `ApiError(400, …, 'RATING_STARS_INVALID')` (missing, not an integer, outside the range) / `ApiError(400, …, 'REVIEW_TOO_LONG')` (longer than `reviewMaxChars` after trimming, counted in UTF-16 code units like the client's `maxLength`). `xid` and `xids` stay in express-validator chains (`validators/rating.validators.js`; `VALIDATION_ERROR`).

**`services/ratingService.js`:**

- `summaries(xids, user?)` → `Map(xid → { average, count, mine })`: one `$match: { xid: { $in } }` + `$group` aggregation (not cached); `average` rounded to one decimal on the server so every view shows the same number; `mine` = the caller's stars or `null` (one extra `find` on `{ xid: { $in }, user }`, only when logged in). Unrated xids are left out.
- `save({ user, xid, rating, review })` → one update-pipeline upsert on `{ xid, user }` that sets `editedAt: $$NOW` only when the document existed and its `rating` or `review` differs; a duplicate-key error (a parallel first save) is retried once as the same upsert. Returns `{ mine, summary }`.
- `remove({ user, xid })` → `deleteOne`; deleting what isn't there is not an error. Returns `{ summary }`.
- `reviews({ xid, user?, before? })` → `{ own, reviews, hasMore }`: `own` = the caller's rating (even with stars only); `reviews` = others' ratings with text, `_id` descending, `reviewsPageSize` per page, `before` = the last `_id`. Authors resolved on read to `{ name }` (`displayName` or `null`; the client shows "A Wandr user"), never id or email.
- `deleteForUser(userId)` → `deleteMany({ user })`; a new `ratings` step in `accountService` STEPS, before `authTokens` (architecture §9.5 step 6).

**Guards (`middleware/requireAccount.js`).** `requireVerified` (after `verifyJWT`; `planKeyOf` = `unverified` → 403 `EMAIL_NOT_VERIFIED`, the code the client already maps to M10) and `requireAccountType('user')` (Partner → 403 `PARTNER_NO_RATINGS`, client M43). Admins pass as their own plan.

**Routes (`routes/ratings.routes.js`,** mounted at `/ratings`):

- `GET /ratings?xid&before` — `ratingsLimiter` → `optionalAuth` → validator → `{ own, reviews, hasMore, summary }`.
- `GET /ratings/summary?xids=a,b,…` — `ratingsLimiter` → `optionalAuth` → validator (up to 50, duplicates merged; xids that aren't letters, digits, `_` or `-` up to 64 are skipped, not refused, since a trip may hold any xid string) → `{ summaries: { [xid]: { average, count, mine } } }`. Used by the trip page, the public link page and the AI cards. Public on purpose (averages only, no names); `mine` only for a logged-in caller.
- `POST /ratings { xid, rating, review? }` — `tripLimiter` → `verifyJWT` → `requireVerified` → `requireAccountType('user')` → validator → `{ mine, summary }`.
- `DELETE /ratings/:xid` — the same chain → `{ summary }`.
- No new HTTP methods or headers, so CORS stays as it is.

**`/attractions`.** After `nearby`, the controller adds `rating: { average, count, mine } | null` to each item from `ratingService.summaries` (with `req.user`). It runs after the `otm:` cache, so the cached list never holds ratings.

**AI (`aiPrompt.js`, `aiAssistant.js`).** New tool `getRatings({ xids })`: only xids from the trip's lookup list or its saved attractions (others dropped, at most 30), so "which of my places is best rated?" works too, answered from `ratingService.summaries` as `{ ratings: [{ xid, average, count }] }`, unrated places left out. A database error answers `{ unavailable: true }`, like `searchAttractions`. System prompt: the ratings come from Wandr users, use `getRatings` when asked for good or best-rated places, say when places have no ratings, never invent one. `aiToolRoundsMax` (3) stays, and the test scripts a search → ratings → answer conversation. Suggestion cards get their ratings on the client (below), so stored suggestions carry none and always show current averages.

**Errors.** `RATING_STARS_INVALID`, `REVIEW_TOO_LONG`, `PARTNER_NO_RATINGS` are new codes; no new `DETAIL_KEYS` (M68a's [n] comes from `plan.fixed`).

### 7.3 Client

- **`api/ratings.js`:** `getReviews(xid, before)`, `getSummaries(xids)`, `saveRating({ xid, rating, review })`, `deleteRating(xid)`.
- **`lib/ratings.js`** (pure, tested): `ratingLine(summary)` and its accessible name (singular "1 rating"); `sortByRating(list, summaries)` (average, then count, unrated last in default order; a `pinned` predicate for **[once Placements]** Sponsored); `reviewCounter(text, fixed)` (shown from `reviewCounterFromChars`, over `reviewMaxChars`); `canRate(user, plan)` → `rate` | `login` | `verify` | `none` (Partner), only to choose what the button does.
- **`hooks/useRatings(xids, initial?)`:** one `Map(xid → summary)` per page, filled from `/attractions` on the search page or `getSummaries` elsewhere, and updated from the `{ mine, summary }` a save or delete returns, so the list, the popup and the panel change together. A failed summaries load leaves the lines out.
- **`components/ratings/`:** `RatingLine` (button, or plain text when `readOnly`), `RateButton` (Rate / Your rating: ★ n, or M72 with Log in / Register links carrying `?next=` the current path and query, or M10 with `ResendVerification`), `ReviewsPanel` (side panel ≥ md, bottom sheet below, built on `ui/Dialog`; M70 + **Try again**; review text as text nodes with `white-space: pre-line` and `break-words`), `RatingForm` (`ui/Dialog`; Save, Cancel, Delete rating → `ConfirmDialog` M69), `StarInput` (radio group, 44 px targets). Toasts via `ui/Toast`.
- **Pages:** `SearchResultsPage` (sort control, ratings in `AttractionCard` and the map popup); `TripPage` read-only view (list and popup; not in `TripEditor`); `SharedTripPage` (`readOnly` lines in the list and popup); `SuggestionCards` (`AI_RATING`, nothing when unrated). `TripMap` gets a `renderPopupExtra(attraction)` prop, so it stays free of rating logic.
- **`lib/messages.js`:** M68–M72 and the unnumbered texts from §5.4, added with architecture §6.17 in the same commit; `RATING_STARS_INVALID` → M68, `REVIEW_TOO_LONG` → M68a with `plan.fixed.reviewMaxChars`, `PARTNER_NO_RATINGS` → M43. M71 is added now but used only **[once PWA]**.

### 7.4 Docs updated in this feature

- `architecture.md`: §6.17 messages; C16 (the public link also shows rating averages); §1.3 "View the trip" row and §13.5 `GET /public/trips/:token` line (C16); §9.2 Rating fields (`editedAt`, timestamps, the paging index) and the summary aggregation over up to 50 xids; §8.3 API surface (`/ratings/summary`); §12 limiter table (`ratings`); §19 tools list unchanged (`getRatings` is already there).
- Progress logs of the specs that waited for ratings:
  - `ai-assistant.md`: the [once Ratings] items (`getRatings`, the card rating and `AI_RATING`; the "Show the best-rated places" starter now has ratings behind it).
  - `email-verification.md`: unverified users are blocked from rating with M10 and get **Resend verification email** next to it.
  - `account-settings.md`: account deletion deletes ratings (the `ratings` step).
  - `search-limits.md`: `/attractions` returns rating averages (architecture §11.3 step 6; placements still wait).
- Project notes: a Ratings line in the server and client architecture.

### 7.5 Left for later

- **[once Placements]** Sponsored pinned on top in both sort orders (`sortByRating`'s `pinned` predicate).
- **[once PWA]** M71 before sending when offline.
- The comparison's average rating (built with the comparison feature).

## 8. How to test

- **Accounts:** guest, unverified, Free, Plus, Partner, admin, a Free viewer of a frozen Plus trip.
- **Server tests (mocked providers):** create, edit, delete; one rating per user under two parallel saves; `editedAt` set only when stars or text change; validation (0 and 6 stars, 2.5 stars, 501 characters, a spaces-only review, review without stars → `RATING_STARS_INVALID`, `REVIEW_TOO_LONG`, bad `xid` and over 50 `xids` → `VALIDATION_ERROR`); guest 401 only on writes, unverified `EMAIL_NOT_VERIFIED` and Partner `PARTNER_NO_RATINGS` 403; a frozen-trip viewer can rate; averages and `mine` in the next `/attractions` response and in `/ratings/summary`; the `otm:` cache holds no ratings; account deletion removes ratings; the review list excludes stars-only ratings, leaves out the caller's own, pages by 20 and never sends an email or user id; `ratings` limiter at 120; `getRatings` drops unknown xids and its result reaches the model; Rating model guard.
- **Client tests:** sort order (average, then count, unrated last, default order kept); rating line and accessible name (singular, one decimal); counter from 450; `canRate` per account type; M68/M68a/M72 and `PARTNER_NO_RATINGS` by code.
- **Manual:** rate from the search list, the search map popup, the trip page list and its map popup; edit in two tabs (last save wins); delete with confirmation; guest → login → back to the same page; public link page shows averages only; AI card rating; 320 px phone with keyboard open; keyboard-only and screen-reader pass of the stars; search at the daily limit, then rate from loaded results and the trip page.

## 9. Progress log ← what's done, what's left

- 2026-12-16: spec written (draft).
- 2026-12-16: server part built: `Rating` model and indexes (in the sync-indexes list), `utils/ratingInput.js`, `ratingService` (guard test), `middleware/requireAccount.js`, `/ratings` routes with `ratingsLimiter`, ratings in `/attractions` after the cache, the `ratings` step in account deletion, the AI `getRatings` tool and prompt rule, `reviewCounterFromChars` in `/me` `plan.fixed`. Architecture (C16, §1.3, §8.3, §9.2, §12, §13.2, §13.5) and the project notes updated. 674 server tests. A review sent as anything but text is `VALIDATION_ERROR`.
- 2026-12-16: client part built: `lib/ratings.js` (line, labels, sort, counter, `rateAction`, dates; tested under three `TZ`), `api/ratings.js`, `hooks/useRatingSummaries`, `components/ratings/` (`RatingsProvider` with the Reviews panel, form, M72/M10 prompt and M69 confirm; `RatingControls`, `StarInput`), `Dialog` `sheet` layouts (bottom sheet on phones; side panel or centred box on md+), ratings in the search list, both map popups, the trip page (read-only view; not in the editor or Add attractions), the public link page (text only) and AI cards. Search list sort **Default** · **Rating**. Architecture §6.17 and `messages.js` (M68–M72 and the other texts; `RATING_STARS_INVALID`, `REVIEW_TOO_LONG`, `PARTNER_NO_RATINGS` mapped). An edit can't be saved until the old review text has loaded, so a failed load never wipes it. 271 client tests.
- 2026-12-17: the **[once PWA]** criteria are built by `feature/pwa`: **Save** and **Delete rating** show M71 offline instead of sending. A trip opened offline from a device copy shows no averages (they are never stored). Still waiting: **[once Placements]**.
- 2026-12-17: the **[once Placements]** criteria are retired: featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`). Nothing waits here any more; `sortByRating`'s `pinned` option and its test are removed.
