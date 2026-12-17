# Search limits

**Status:** done
**Priority:** Protect (UC-1; the plan limits that make Free and Plus differ)
**Risk level:** full (limits, personal data, every search goes through it)
**Uses shared modules:** PLANS / quotaService

## 1. Goal

**For the user:** searching stays fast and fair. Everyone gets a daily number of searches that
fits their plan, reloading results never costs a second search, and when the limit is reached the
page says so clearly and says when it resets.

**For the business:** OpenTripMap and geocoding have daily quotas shared by all users, so one heavy
user or script must not use them up for everyone. The limit is also one of the visible differences
between plans (guest 30 per IP, unverified 30, Free 60, Plus 150, Partner 60), a reason to
register, confirm the email and upgrade.

## 2. Use cases

- **UC-1** steps 3–6, exceptions E5 (daily limit), E6 (attractions unavailable), E9 (too fast).
- **UC-4** step 6: searching to add attractions while editing counts too (trip-editing spec).
- **Decision 0004** (where and how a search is counted, what the search page shows). Its status
  changes to "implemented" when this lands.
- **architecture.md** §1.2 and §3.1 (searches a day per plan), §3.4 (how usage is counted), §8.4
  (`/attractions` needs dates), §9.2 (Usage, SearchKey, SearchLog, SearchDaily), §10.3 (`usage` in
  `/me`), §11.1–§11.4 (quotaService, search, atomic counters), §21 (`DAILY_SEARCH_LIMIT`).
- **requirements.md** §6 data table (daily search counter) and D6 (keyed IP hash).

**Already built** (Group 4, `chore/quota-service`): `quotaService.consumePersonal` /
`refundPersonal`, `usage.incrementIfBelow`, the `Usage` model with its TTL index, `days.js`
(Warsaw day, next midnight), `ipHash.js` with `SEARCH_IP_HASH_KEY`, the `searchLimiter` burst
limiter, `callProvider` for OpenTripMap, and the `DAILY_SEARCH_LIMIT` → M1 (+ M2) mapping in
`messages.js`. This feature connects them.

**Decisions (agreed 2026-12-14):**

| #   | Decision                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | The anonymous search log (SearchLog + SearchDaily, for Partner trend reports) is written **in this feature**, so reports have history when they ship. It holds no user ID, no IP, no text from the browser.        |
| S2  | New trips store the destination's `placeId` (and `timezone`), so a search from trip editing uses the same place key as the search page and isn't counted twice on the same day.                                     |
| S3  | A guest at the limit sees M1 with **Register**; unverified: M1 + M2 with **Resend verification email**; Free: M1 (+ **Upgrade to Wandr Plus** once Stripe exists); Plus and Partner: M1 only. No new copy.         |
| S4  | No refund when OpenTripMap fails after a search was counted: retrying the same search the same day is free anyway (once per key). **Accepted cost:** during an outage, every *different* place or dates the user tries still uses one search, though no attractions come back. **Exception:** when Wandr's own daily OpenTripMap budget is used up (503 `OPENTRIPMAP_BUDGET_EXHAUSTED`, refused before any call, until midnight), the search is refunded (`refundPersonal`). |

## 3. Acceptance criteria

**Counting**

- [ ] A search is counted in `GET /api/attractions`, **before the cache**, so a search served from
      the cache counts too (0004).
- [ ] It counts **once per subject + place + start + end + Warsaw day**. Reloading the results,
      going back to them or opening the same search in another tab doesn't count again.
- [ ] The subject is the account (`u:<userId>`) for a valid token, otherwise the guest's IP as a
      keyed hash (`g:<HMAC>`). A missing, invalid or expired token means "guest" and never returns
      401 (`optionalAuth`).
- [ ] The place is `om:<placeId>` when the request has `place`, otherwise the location rounded to
      2 decimals (`ll:<lat2>,<lng2>`).
- [ ] The daily limit is `PLANS[plan].searchesPerDay` for the subject's current plan. A user who
      confirms their email during the day keeps their count and gets the higher limit at once.
- [ ] Counters and keys expire at the next midnight in Warsaw.
- [ ] Check and count are one atomic operation: parallel requests can't go over the limit
      (`incrementIfBelow`, rule 5).
- [ ] A guest who registers or logs in starts a new count that day (0004).

**At the limit**

- [ ] Over the limit with a **new** search → 429 `DAILY_SEARCH_LIMIT` with `details: { plan,
      resetsAt }`. Nothing is read from the cache or fetched from OpenTripMap.
- [ ] A search **already counted today** still works after the limit is reached.
- [ ] Too many requests in 15 minutes → 429 `RATE_LIMITED` (M3) from the burst limiter, which runs
      first and doesn't use up the daily limit.

**Search page (client)**

- [ ] The request sends `lat`, `lng`, `start`, `end` and `place` (from geocoding's new `placeId`).
- [ ] The page waits for the attractions response before showing the weather and the map, so an
      over-limit user never sees the page appear and then disappear (0004 §3).
- [ ] Only a limit error hides the page: `DAILY_SEARCH_LIMIT` → M1 (+ M2 for unverified) with the
      follow-up for the plan (S3); `RATE_LIMITED` → M3.
- [ ] Any other attractions error (M35, M35a, timeout, 5xx) still shows the weather and the map,
      with the error in the list; "Save trip" stays available (UC-1 E6).
- [ ] Opening a saved trip never calls `/attractions`, so it never counts.

**Usage in `/me` and in the response**

- [ ] `GET /auth/me` returns `usage: { searchesToday, resetsAt }` (architecture §10.3;
      `aiMessagesToday` comes with the AI feature).
- [ ] The `/attractions` response for a logged-in user includes `usage: { searchesToday }`, so a
      page can show "[used]/[limit]" without calling `/me` again (used by trip editing).

**Anonymous search log (S1)**

- [ ] The first count of a search also writes one SearchLog record (`placeKey`, Warsaw day,
      dates) and increments SearchDaily (`day`, `placeKey`, travel month). Never on a repeat or a
      refused search. No user ID, IP or text from the browser.

## 4. Edge cases and errors

| Case                                                        | What happens                                                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Old client** (no `start`/`end`, before the client is live) | Counted with the dates `-`, so once per place per day (architecture §8.4). The server merges first and works with the deployed client.                     |
| **Invalid input**                                           | `lat`/`lng` via `parseCoord`; `start`/`end` strict ISO dates (both or neither); `place` digits ≤ 12; `radius` from the allowed list → 400 `VALIDATION_ERROR`. Checked before counting. |
| **Impossible dates**                                        | The trip date rules (`utils/tripDates.js`): end not before start, at most 30 days, start at most 2 years ahead → 400 `VALIDATION_ERROR`, not counted. **A past start is allowed** (trip editing searches for past trips). The search form already blocks these, so only hand-made requests see the 400. |
| **Geocoding at the limit**                                  | A user at the daily limit can still type new places: each one uses a geocoding request (shared budget, 8,000 a day) before `/attractions` refuses. Accepted: repeats come from the 7-day cache, the burst limit caps it at 30 per 15 minutes per IP, and a script bypasses the client anyway. |
| **Same search at 23:59 and 00:01 (Warsaw)**                 | Counts on both days: the key includes the day.                                                                                                              |
| **Parallel requests at the last search**                    | Exactly one is counted; the rest get 429 unless they are the same search (same key).                                                                       |
| **Same search twice in parallel**                           | Counted once (unique key insert).                                                                                                                           |
| **Counter store error** (MongoDB)                           | 500, never fail-open (same rule as the burst limiters).                                                                                                     |
| **OpenTripMap budget used up**, uncached place              | 503 `OPENTRIPMAP_BUDGET_EXHAUSTED` → M35a in the list; weather and map shown; the search is **refunded** (S4 exception); cached places still load and count as usual. |
| **OpenTripMap down / timeout**                              | M35 in the list; same as above.                                                                                                                             |
| **Guests behind one IP** (office, CGNAT)                    | They share 30 a day. Accepted in 0004; revisit if it shows up in normal use.                                                                                |
| **Extra accounts for extra searches**                       | A guest uses 30, registers (a new count, limit 30 while unverified) and confirms (60): about 90 a day. Each further account adds 30 more, at most 5 new accounts an hour (register limit) and each needs a real email to go further. Accepted: by design in 0004. |
| **Old trips count twice**                                   | A trip saved before S2 has no `placeId`, so a search from trip editing uses the `ll:` key and can count once more on a day the search page already counted the `om:` key. Accepted: small and rare. |
| **Forecast at the limit**                                   | The browser fetches the forecast **in parallel** with the attractions request and keeps it hidden until attractions answer (0004 §3). On a limit error it is never shown. Keep it parallel: it's faster. |
| **User logs out mid-day**                                   | Becomes a guest again: the IP's count applies.                                                                                                              |
| **Unverified at the limit**                                 | M1 + M2 and **Resend verification email**; after confirming, the same count with the limit of 60.                                                          |
| **Plan changes** (Plus ends or starts)                      | The new plan's limit applies to the next new search; the count is kept.                                                                                     |
| **Admin**                                                   | As their own plan (§1.2).                                                                                                                                   |
| **Token expired while searching**                           | Counted as a guest, no 401, no logout from this route.                                                                                                      |
| **Mobile screen**                                           | The limit message and its button fit at 320 px; button ≥ 44 px.                                                                                             |
| **Empty data**                                              | No attractions found → the list's existing empty state; the search counts.                                                                                 |

## 5. Interface and copy

- **Search page while attractions load:** the existing loading skeletons for the whole page, up to
  8 seconds for an uncached place (the upstream timeout). No new copy.
- **Search page at the daily limit:** the page body is replaced by M1 (+ M2 for unverified) and
  one button for the plan (S3). The search bar stays, so the user can see it isn't broken.
- **Search page, too fast:** M3 in the same place, no button.
- **Search page, other attractions errors:** unchanged (message in the list).

**Messages:** all existing, used word for word: M1, M2, M3, M35, M35a, "Register", "Resend
verification email", "Upgrade to Wandr Plus" (once Stripe exists). No new copy.

## 6. Out of scope (what we are NOT doing now)

- Partner trend reports (they read SearchDaily later).
- Ratings and featured placements in the `/attractions` response (§11.3 step 6).
- Counting the forecast (it comes from the browser, 0003 / 0004).
- Moving geocoding to the browser (0004, "Revisit when").
- Counting guests by anything other than IP.
- A "[used]/[limit]" hint on the search page itself (trip editing shows it in its panel).
- The AI part of `usage` (`aiMessagesToday`).

## 7. Technical plan

**Server** (merges and goes live first):

- `routes/attractions.routes.js`: `searchLimiter` → `optionalAuth` → validator → controller.
- `validators/attractions.validators.js`: `lat`, `lng`, `start`/`end` (both or neither, strict
  ISO, then `checkEndDate` and the 2-years-ahead bound from `utils/tripDates.js`, with no
  past-start rule; a small `allowPast` option there, not a copy), `place` (`/^\d{1,12}$/`),
  `radius` (allowed list).
- `services/searchCounter.js` (or a `search` feature inside `quotaService`, rule 3):
  1. subject: `u:<id>` or `g:<hashIp(req.ip)>`; plan from `planKeyOf`.
  2. `placeKey`, then `onceKey = HMAC(subject|placeKey|start|end|day)` with `SEARCH_IP_HASH_KEY`.
  3. Insert `{ _id: onceKey, expiresAt: nextMidnight(WARSAW) }` into SearchKey. Duplicate key →
     already counted today, continue.
  4. New key → `consumePersonal({ metric: 'search', subject, limit, code: 'DAILY_SEARCH_LIMIT',
     plan })`. Refused → delete the key, rethrow the 429.
  5. First count only (S1): insert SearchLog, `$inc` SearchDaily (upsert).
  - Then `callProvider` (`opentripmap`) as today.
- Models: `SearchKey` (TTL on `expiresAt`), `SearchLog` (TTL 30 days), `SearchDaily` (unique
  `{ day, placeKey, travelMonth }`). All three added to `scripts/sync-indexes.js` MODELS.
- `openMeteoService` geocoding results gain `placeId` (Open-Meteo `id`).
- `/auth/me` gains `usage.searchesToday` (`getCount('search:u:<id>:<day>')`) and `resetsAt`.
- S2: `createTripValidator` and `pickCreateTripFields` accept `destination.placeId` (digits ≤ 12)
  and `destination.timezone` (`isValidTimeZone`).
- Logs: none new. Never log the subject, IP hash, place or dates.

**Client** (merges after the server is live on Render):

- `SearchBar` puts `place` (the geocoding `placeId`) in the URL.
- `api/attractions.js` sends `start`, `end`, `place`; returns `{ attractions, usage }`.
- `SearchResultsPage`: waits for attractions before showing weather and map; on
  `DAILY_SEARCH_LIMIT` / `RATE_LIMITED` replaces the body with the message and the S3 button.
- `createTrip` sends `placeId` and `timezone` (S2).

**Indexes and migrations:** three new collections with indexes (listed in the PR; on production
the user runs `npm run indexes` → dry run → `--apply`). No data migration: old trips simply have no
`placeId`, and their searches use the `ll:` key.

**Docs:** decision 0004 status → implemented; architecture §8.3 (`/attractions` params, response
`usage`), §9.2 if the models differ.

## 8. How to test

**Automated (server, mongodb-memory-server, fetch guard, an `ipFactory` IP per test):**

- Same search twice → counted once; different dates or place → counted twice.
- Guest: counted per IP; two IPs → separate counts. User: counted per account, whatever the IP.
- A guest's searches don't count against the account after login (new subject).
- At the limit: a new search → 429 `DAILY_SEARCH_LIMIT`, `details.plan`, `details.resetsAt`, and
  OpenTripMap not called (fetch guard); an already-counted search → 200.
- Limits per plan: guest and unverified 30, Free 60, Plus 150, Partner 60 (from `PLANS`, never
  hard-coded in the test).
- Parallel requests at the last search → exactly one succeeds.
- Cache hit still counts.
- OpenTripMap budget used up → 503 `OPENTRIPMAP_BUDGET_EXHAUSTED` and the search refunded (count
  unchanged); OpenTripMap down → 502 and the search stays counted.
- Burst limiter before the daily limit: the 31st request in 15 min → `RATE_LIMITED`, daily count
  unchanged.
- Invalid / expired token → counted as a guest, 200, never 401.
- No `start`/`end` → counted with `-`; only one of them → 400.
- Dates: end before start, 31 days, start more than 2 years ahead → 400 and not counted; a past
  start → 200 (under several `TZ` values).
- SearchLog / SearchDaily written once per first count, never on a repeat or a 429; they hold no
  user ID or IP.
- `/me` `usage.searchesToday` matches; `GET /trips/:id` doesn't change it.
- Keys and counters expire at Warsaw midnight (`days.js` under several `TZ` values, already
  tested; the key's day part checked here).

**Client:**

- `getAttractions` sends `start`, `end`, `place`.
- Error mapping: `DAILY_SEARCH_LIMIT` with `plan: 'unverified'` → M1 + M2; `RATE_LIMITED` on the
  search page → M3.

**Manual (live site):**

1. Guest: search, reload, back, same search in a new tab → counted once (check `/me` after
   registering is 0).
2. On the dev server, use up a guest's 30 searches (30 different date ranges; limits are never
   lowered for testing) → M1, page hidden, search bar still there; an earlier search still opens.
3. Unverified at the limit → M1 + M2 + Resend; verify → can search again up to 60.
4. OpenTripMap down (dev: invalid key) → weather and map still shown, M35 in the list.
5. Mobile 320 px: limit message and button.

## 9. Progress log

- 2026-12-14: Spec drafted. Order: after `feature/trip-draft`, before `feature/trip-editing`.
- 2026-12-14: Server part done (PR 1): `searchCounter.countSearch` on `/attractions` (optionalAuth,
  validator with the trip date rules and `allowPast`, `place`, `radius` from
  `LIMITS.attractionRadiiMeters`), models `SearchKey` / `SearchLog` / `SearchDaily` (in the index
  script), refund on `OPENTRIPMAP_BUDGET_EXHAUSTED`, `placeId` on geocoding results, `usage` in
  `/me` and the response, `placeId` / `timezone` on new trips. Tests: `api.searchLimits.test.js`,
  `allowPast` under every `TZ`. A test found that the geocoding cache stores missing optional
  fields as `null` (older than this branch); fixed here: `cacheStore.set`
  stores the value as JSON, for every provider (audit §8 Group 5 marked).
- 2026-12-14: Client part (PR 2): `SearchBar` adds `place`; `getAttractions` sends `start`, `end`,
  `place` (`lib/attractionsQuery.js`, empty values left out, no radius) and returns
  `{ attractions, usage }`; the search page keeps weather and map behind skeletons until
  attractions answer, and shows `SearchLimitNotice` on `DAILY_SEARCH_LIMIT` / `RATE_LIMITED`
  (Register for guests, Resend for unverified, nothing yet for Free until Stripe); new trips send
  `placeId` and `timezone` (`tripPayload`, only values the server accepts); trip drafts keep
  `place` (older drafts without it stay valid). Decision 0004 → implemented.
- 2026-12-16: `usage.aiMessagesToday` in `/me` is built by `feature/ai-assistant`.
- 2026-12-16: `/attractions` returns each place's rating (average, count, the caller's own stars), added after the cache (`feature/ratings`). Placements still wait.
- 2026-12-17: Featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`), so `/attractions` adds only ratings. Partners are refused before counting (`PARTNER_NO_SEARCH`) and Partner trend reports read SearchDaily (partner-reports spec).
