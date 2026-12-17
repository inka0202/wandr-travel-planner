# Destination comparison

**Status:** done.
**Priority:** Low
**Risk level:** minimal (the comparison is not saved and lives in the browser, Plan.md Stage 3)
**Uses shared modules:** PLANS (`compare: { min, max }` for the number of trips; the comfort range in `LIMITS`); `can()` (`compare`, architecture §13.2). Not quotaService: the forecast is a browser call to Open-Meteo, outside it (architecture §4, decision 0003), and ratings come from our own database. Not emailService, not the Stripe webhook (the plan comes from `/me`).

## 1. Goal

A Plus user often has two or three ideas for the same weekend ("Lisbon or Porto?"). Today they open each trip, read the forecast strip and count the attractions in their head. The comparison puts 2–3 saved trips side by side and highlights the best value in each row, so the choice takes seconds.

For the business it is one of the Plus benefits listed in the plan picker ("Folders, destination comparison and forecast alerts", architecture §6.13), and it reuses data Wandr already has: the browser forecast and our own ratings.

## 2. Use cases

- Brief §3.11 Destination comparison.
- Decision B12: trips shared with the user can be compared.
- Decision A6 and architecture §2.2: when Plus ends, comparison stops.
- Architecture §1.2 (account types), §1.3 ("Put the trip in own folder, compare it"), §13.2 (`compare`: any member, actor on Plus).
- Ratings spec §2: comparison uses the same rating data.

**Who can compare**

| Account type | Compare | What they see |
| ------------ | ------- | ------------- |
| Guest | — | `/compare` → login, then back (return address kept) |
| Unverified | — | M77 with **Upgrade to Wandr Plus**, which (as everywhere) leads to M11 (K10) |
| Free (incl. after a downgrade) | — | **Compare** button with a Plus badge → M77 |
| Plus | ✓ 2–3 trips they own or are a member of (any role) | Full feature |
| Partner | — | No button (no trips); `/compare` → M77 without an upgrade button |
| Admin | as own plan | No extra powers (C3) |

The trip owner's plan doesn't matter: a Plus viewer can compare a frozen trip of a Free owner (architecture §13.2). Trip role doesn't matter either.

**Decisions for this spec (agreed 2026-12-17; K5–K10 confirmed the same day):**

| # | Decision |
| - | -------- |
| K1 | **Comparisons are not saved** (Q1 a). The user picks trips each time; the page address holds the trip IDs (`/compare?trips=<id>,<id>[,<id>]`), so it can be bookmarked or reloaded. Nothing to store, nothing to clean up on downgrade or trip deletion. |
| K2 | **Temperature "best" = closest to a comfort range** (Q2 a): the average daytime high closest to 18–24 °C (`LIMITS.compareComfortC`). A value inside the range has distance 0. |
| K3 | **Weather rows summarise the forecast days of the trip** (Q3 a): only trip days inside the forecast window count; a partial trip shows "Forecast for [n] of [m] days". |
| K4 | **Average rating is weighted** (Q4 a): all individual ratings of the trip's saved attractions, averaged together. |
| K5 | **Entry point is My Trips** — a **Compare** button turns on selection mode with checkboxes. No entry from the trip page (out of scope). |
| K6 | **Free users see the button with a Plus badge** and get M77 with **Upgrade to Wandr Plus**, the same pattern as folders (M74). |
| K7 | **Every trip in My Trips can be picked**: owned and shared, any role, frozen or read-only, past or future. Past trips simply show M40a in the weather rows. |
| K8 | **The highlight follows the displayed (rounded) values**, ties highlight every tied trip, and a row where all trips are equal or fewer than 2 trips have a value gets no highlight. |
| K9 | **Forecast days are the trip dates that appear in the forecast**, which Open-Meteo returns in the destination's time zone (the trip's stored `timezone`, or `auto` when a trip has none). No forecast / passed (M40, M40a) is decided by the trip page's rule (`lib/tripView.js#forecastState`, the user's own date), so a trip never shows a forecast on one page and M40a on the other. |
| K10 | **Unverified users get M77 with the usual Upgrade button**, which leads them to M11 (every upgrade goes through `UpgradeButton`). No separate Resend button on this page. |

## 3. Acceptance criteria

**Picking trips (My Trips)**

- [ ] When a Plus user with at least 2 trips in My Trips selects **Compare**, then each trip card shows a checkbox, the header shows "Select [min] or [max] trips" and "[n] of 3 selected", and **Compare trips** stays disabled until 2 are selected.
- [ ] When 3 trips are selected, then the other checkboxes are disabled with the hint "You can compare up to 3 trips".
- [ ] When the user selects **Compare trips**, then `/compare?trips=…` opens with the trips in the order they were selected.
- [ ] When the user selects **Cancel**, then selection mode ends and nothing is kept.
- [ ] When a Plus user has fewer than 2 trips, then **Compare** is disabled with the hint "Save at least 2 trips to compare them".
- [ ] Folders (Plus) stay visible in selection mode; trips can be picked from any folder and from Unsorted.
- [ ] When a Free user selects **Compare** (Plus badge), then M77 opens with **Upgrade to Wandr Plus** / **Cancel**.

**The comparison page**

- [ ] When the page opens, then the server checks `can(compare)` for every trip ID; the client only hides buttons.
- [ ] Each column shows the trip title, destination, dates, "Shared by [owner name] · Editor/Viewer" for shared trips, **Open trip** and **Remove** (only while 3 trips are shown).
- [ ] The rows are, in this order: **Temperature**, **Chance of rain**, **Wind**, **Saved attractions**, **Average rating**.
- [ ] **Temperature** shows the average daily high and low over the forecast days of the trip ("[high]° / [low]°"); best = high closest to the comfort range (K2).
- [ ] **Chance of rain** shows the highest daily precipitation probability over those days ("Up to [n]%"); best = lowest.
- [ ] **Wind** shows the highest daily maximum wind over those days ("Up to [n] km/h"); best = lowest.
- [ ] **Saved attractions** shows the number of saved attractions; best = highest.
- [ ] **Average rating** shows the weighted average (K4) with "[r] of [n] places rated"; best = highest. Trips with no rated attraction show "No ratings yet" and don't compete.
- [ ] The best value in each row is highlighted by colour **and** a "Best" label (not colour alone, NFR accessibility), following K8.
- [ ] Forecast days are the trip dates that appear in the trip's 7-day forecast (K9). When some but not all trip days are covered, the weather cells show "Forecast for [n] of [m] days".
- [ ] Averages are taken over the daily values as the trip page shows them (whole degrees, whole km/h), then rounded for display.
- [ ] When no trip day is in the window yet (trip starts more than 7 days ahead), then the three weather cells show M40 "No forecast yet" and the column doesn't compete in those rows.
- [ ] When all trip days have passed, then the weather cells show M40a and the column doesn't compete in those rows; attractions and rating still compare.
- [ ] Each forecast is fetched in the browser, one request per trip, in parallel; one failing forecast doesn't block the others.
- [ ] When the user selects **Remove** in a 3-trip comparison, then that column disappears, the address updates and highlights are recalculated. With 2 trips, **Remove** is hidden.
- [ ] **Change trips** returns to My Trips in selection mode with the current trips already ticked.
- [ ] Opening a comparison never uses a search, an AI message or any global budget.

**Plan and access**

- [ ] When a Plus user's subscription ends (webhook), then the next load of `/compare` shows M77; there is no saved data to hide or restore (K1).
- [ ] When the user upgrades again, then comparison works at once.
- [ ] A trip the user can't view looks the same whether it exists or not (UC-2 E7).

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| Address with fewer than 2 or more than 3 IDs, duplicates or invalid IDs | M78 with **Choose trips** (My Trips, selection mode). No request for valid-looking IDs is wasted on partial data |
| One trip deleted, or the user removed from it / left it, 2 still available | That column shows M21 in place of values; the remaining 2 compare. **Remove** on the dead column cleans the address |
| Fewer than 2 trips still available | M79 with **Choose trips** |
| Comparison data can't load (server error) | M80 with **Try again** |
| No connection when opening | "Connection failed. Check your internet and try again." (architecture §6.10) |
| One forecast fails (Open-Meteo down or rate-limited per IP) | Weather cells of that column show M36; the column doesn't compete in weather rows; other rows work |
| All forecasts fail | All weather cells M36, no weather highlights; attractions and rating rows still work |
| Trip in progress | Only today and later trip days count; "Forecast for [n] of [m] days" if the trip ends after the window |
| Trip of 1 day | Works as any other; high/low of that day |
| Trip with 0 attractions | "No places yet" (counts as 0); rating "No ratings yet" |
| All trips have the same value in a row (e.g. 0 attractions each) | No highlight in that row (K8) |
| Two trips tie for best | Both highlighted |
| Same destination in two trips (different dates) | Allowed; the columns differ by title and dates |
| Trip is frozen or over the Free limit of its owner | Compared like any other (`can(compare)` doesn't depend on the owner's plan) |
| A collaborator edits a shared trip while the page is open | No live update; reload shows the latest data |
| Plus ends while the page is open | The open page keeps its data; the next load or **Try again** shows M77 |
| Free user opens an old bookmarked `/compare` link | M77 |
| Guest opens `/compare` | Login page; after login comes back to the same address |
| Partner opens `/compare` | M77 without a button ("Go to home" isn't in the agreed copy; the navbar is there) |
| Unverified user opens `/compare` | M77 with **Upgrade to Wandr Plus**, which opens M11 (K10) |
| Trip saved without a time zone (older trips) | Forecast fetched with `timezone=auto`; Open-Meteo picks the destination's zone |
| Around midnight, the user's date and the destination's differ | M40/M40a follow the user's date, the counted days follow the forecast's dates (K9). If no trip date is in the forecast, the cells show M40 (trip starts after the forecast) or M40a (trip ended before it); no numbers are invented |
| Mobile (≤ 375 px), 3 trips | Row labels stay fixed on the left; columns keep a readable minimum width and the table scrolls sideways if needed; titles wrap to 2 lines then truncate; buttons ≥ 44 px |
| Global budgets used up (OpenTripMap, geocoding, Gemini, email) | No effect: comparison uses none of them |

## 5. Interface and copy

### 5.1 My Trips (selection mode)

- Header button **Compare** (Free: with a "Plus" badge, as **New folder**).
- In selection mode the header shows: "Select [min] or [max] trips" · "[n] of [max] selected" · **Compare trips** · **Cancel**. Card checkbox accessible name: the trip title.
- Disabled checkbox hint: "You can compare up to 3 trips".
- Disabled **Compare** hint (fewer than 2 trips): "Save at least 2 trips to compare them".

### 5.2 Comparison page (`/compare`)

- Title **Compare trips**; buttons **Change trips**.
- Legend under the title: "The best value in each row is highlighted. Weather is the forecast for the trip dates."
- Column header: [Trip title] · [Destination] · [start date] – [end date] · "Shared by [owner name] · Editor" / "· Viewer" · **Open trip** · **Remove** (accessible name "Remove from comparison").
- Rows and cells:

| Row | Cell | Accessible text |
| --- | ---- | --------------- |
| Temperature (hint: "Best: closest to [min]–[max] °C") | [high]° / [low]° | High [high] °C, low [low] °C |
| Chance of rain | Up to [n]% | — |
| Wind | Up to [n] km/h | — |
| Saved attractions | [n] places · 1 place · No places yet | — |
| Average rating | ★ [avg] · [r] ratings — [k] of [n] places rated · No ratings yet | Rated [avg] out of 5 from [r] ratings |

- Weather cell notes: "Forecast for [n] of [m] days" · M40 · M40a · M36.
- Best marker: "Best" (visible label next to the highlighted value).
- Units and temperature rounding match the trip page forecast.

### 5.3 Messages

Reused word for word: M11 (button **Resend verification email**), M21, M36, M40, M40a, M43, "Upgrade to Wandr Plus", "Connection failed. Check your internet and try again.", "Too many requests. Try again in 15 minutes."

New (to add to architecture §6.19 and `messages.js`; IDs follow M76):

| ID | When | Text |
| -- | ---- | ---- |
| M77 | Not on Plus (button, `/compare`, `PLUS_REQUIRED`) — **Upgrade to Wandr Plus** / **Cancel** (page: **Go to my trips**) | Destination comparison is a Wandr Plus feature |
| M78 | Address invalid (wrong number of trips, duplicates) — **Choose trips** | Pick [min] or [max] trips to compare. |
| M79 | Fewer than 2 of the trips still available — **Choose trips** | Some of these trips are no longer available. Pick [min] or [max] trips to compare. |
| M80 | Comparison can't load — **Try again** | Couldn't load the comparison. |
| — | Buttons and labels | **Compare** · Plus · **Compare trips** · **Cancel** · **Change trips** · **Open trip** · **Remove** · **Choose trips** · Best |
| — | Picker texts | Select [min] or [max] trips · [n] of [max] selected · You can compare up to [max] trips · Save at least [min] trips to compare them |
| — | Page texts | Compare trips · The best value in each row is highlighted. Weather is the forecast for the trip dates. · Best: closest to [min]–[max] °C · Forecast for [n] of [m] days |
| — | Row names | Temperature · Chance of rain · Wind · Saved attractions · Average rating |
| — | Cell texts | Up to [n]% · Up to [n] km/h · [n] places · 1 place · No places yet · [k] of [n] places rated · No ratings yet |

[min] and [max] (2 and 3) come from `PLANS.plus.compare` through `/me`, never hard-coded.

## 6. Out of scope (what we are NOT doing now)

- Saving, naming or sharing comparisons (K1); comparisons on the public link page.
- Comparing unsaved search results or destinations without a trip.
- More than 3 trips; a day-by-day weather view (K3).
- A user-chosen ideal temperature, "warmer/cooler" toggle, or weights per row.
- Climate averages for dates beyond the forecast window.
- Live updates while the page is open.
- Starting a comparison from the trip page (K5), or grouping by folder in the picker (folders spec §6).
- Prices (flights, hotels), distance or travel time.
- An AI recommendation ("Which should I pick?").
- Print or export.

## 7. Technical plan

Checked against the code on 2026-12-17: `PLANS.plus.compare = { min: 2, max: 3 }` (other plans `null`), `can.js` `compare` = any member + actor on Plus (table test `plusMembersOnly('compare')`), M76 is the last message, the browser forecast already has daily high/low, rain chance and max wind.

**Server (`feature/comparison`, merges first)**

- **Route:** `GET /trips/compare?ids=<id>,<id>[,<id>]` in `trip.routes.js`, declared before `/:id` (router-wide `verifyJWT`; `tripLimiter` as for every trip route). Order: `requireAccount.js#requireFeature('compare')` (403 `PLUS_REQUIRED` for Free, unverified and Partner — before the IDs are read, so a Free user learns nothing about them) → validator (comma list, ObjectIds, no duplicates, count within `PLANS[plan].compare`; else 400 `VALIDATION_ERROR`) → controller.
- **Per-trip access:** for each ID, `access/tripAccess.js` (membership-scoped) + `can(compare)`. Denied or missing → `{ id, gone: true }`, so someone else's trip and a missing one answer the same (UC-2 E7) and one gone trip doesn't fail the others. The whole response is 200 with the trips in request order.
- **Shape:** a new `services/tripView.js#comparisonView` (never the raw document): `id, title, destination { name, country, latitude, longitude, timezone }, startDate, endDate, role, ownerName` (only when the caller isn't the owner), `attractionCount`, `ratings { sum, count, ratedPlaces }`. No emails, no link, no member list.
- **Weighted rating (K4):** new `ratingService.totals(xids)` → `Map<xid, { sum, count }>` (one `$group` over all xids of all trips, ≤ 3 × `LIMITS.attractionsPerTrip`, no rounding). Reason: `summaries()` rounds each average (`round1`), so averaging those would differ from K4. The controller adds them up per trip.
- **Limits:** `LIMITS.compareComfortC = { min: 18, max: 24 }`, added to `UI_LIMITS` so it reaches `/me` `plan.fixed`; row in architecture §3.2. Trip counts come from `PLANS.plus.compare` through `/me` `plan.limits`.
- No new model, index or migration. No quotaService, emailService or socket event.

**Client (after the server is live)**

- **Pure `lib/compare.js`** (unit-tested under several `TZ`): `parseIds(query, { min, max })` → ids or `null` (M78); `forecastSummary(trip, forecast, now)` → `{ state: 'later' | 'passed' | 'forecast', days, total, high, low, rain, wind }` (K9: state from `tripView.js#forecastState`, days = trip dates found in `forecast.daily`); `comfortDistance(high, { min, max })`; `best(values, { score, higher })` → indexes to highlight (K8: compares displayed values, ties, all equal or < 2 values → none); `weightedRating({ sum, count })` → rounded to 1 decimal.
- **Page:** `pages/ComparePage.jsx` at `/compare` behind `ProtectedRoute` (guest → login with `?next`). Not on Plus → M77 with `UpgradeButton` (Free → picker, unverified → M11, Partner → nothing, K10). Data through `hooks/useFetch`; each column fetches its own forecast with `api/weather.js#getWeather({ lat, lng, tz })` in its own `useFetch`, so one failure only shows M36 in that column. `WeatherAttribution` under the table.
- **Errors:** `errorMessage(err, { on: 'compare' })`: `PLUS_REQUIRED` → M77 (today it always maps to M12, the sharing text), `VALIDATION_ERROR` → M78, network → the §6.10 text, other → M80. Gone columns show M21; fewer than 2 live → M79.
- **My Trips:** `components/compare/CompareButton` (Plus badge + M77 dialog on Free, as `NewFolderButton`); selection mode in `DashboardPage` with a checkbox on each trip card (name = trip title), state in the URL (`?select=1&trips=…`) so **Change trips** comes back with the ticks.
- `api/trips.js#compareTrips(ids)`.

**Work other features left for this one**

- `wandr-plus.md` **[once Compare]**: the locked comparison control shows M77 with **Upgrade to Wandr Plus** (K6, K10), and comparison works again after upgrading without logging out (My Trips already reloads on a plan change).
- `ratings.md` §6/§7: the comparison's average rating is built here (K4, `ratingService.totals`).
- `account-settings.md` (later features add deletion steps, architecture §9.5): nothing to add, comparisons are not stored (K1).
- Audit §8 Group 5, "lazy-load pages": `ComparePage` is added with `React.lazy`; the rest of the item stays open. Other open Group 5 items (`useFetch` aborting, NotFound link-in-button, TripPage weather error) are in code this feature doesn't change.

**Docs in the same branch**

- Architecture: M77–M80 and the labels in §6.19 (with `messages.js` in the same commit, the parity test), §3.2 `compareComfortC`, the route in part 2, §2.3 "Shared trips leave their comparisons" → "Comparison stops" (nothing is stored, K1).
- `wandr-plus.md` progress log: **[once Compare]** built (locked control → M77 + Upgrade, works again after upgrading without logging out).
- Project notes: one line for the route and `lib/compare.js`.

## 8. How to test

**Automated:**

- `can.table.test.js` already covers `compare`; check its rows: any member role, actor Plus ✓; actor Free, unverified, Partner, link visitor ✗; owner on Free doesn't matter.
- Integration: the comparison route calls `can(compare)` for every ID; Free, unverified and Partner → 403 `PLUS_REQUIRED` (also with invalid IDs); a trip of someone else and a non-existent ID give the same `{ id, gone: true }`; 1 or 4 IDs, duplicates and non-ObjectIds → 400; owner, editor and viewer on Plus each get their trip; a Free owner's trip compares for a Plus viewer; no emails or link in the answer; rating sums match the stored ratings.
- Unit: forecast summary (trip fully inside, partly inside, starts in 10 days, ended yesterday, in progress, 1-day trip, missing time zone); best value (ties, all equal, one value only, rounding 25.4 vs 24.6 shown as 25 and 25 = tie, both inside the comfort range = tie at 0); weighted rating (unrated places excluded, no ratings at all).
- Client: M77–M80 texts exist for their codes; count copy reads from `/me`.

**Manual (Plus account, Stripe test mode):**

1. 3 trips: one in 3 days, one starting in 4 days and lasting 6, one in 3 weeks → full, "Forecast for 3 of 6 days", M40.
2. One past trip → M40a, attraction and rating rows still highlighted.
3. A trip shared with you as viewer, owner on Free → compares normally, column shows "Shared by…".
4. Remove a column, **Change trips**, reload the page, bookmark and reopen.
5. Delete one trip in another tab, reload → M21 column; delete a second → M79.
6. Block `api.open-meteo.com` in devtools → M36 in weather cells, other rows work.
7. Cancel Plus and end it via the test clock / webhook → M77 on reload and on the My Trips button.
8. 375 px wide phone: 3 trips readable, labels fixed, 44 px buttons; screen reader reads "Best".

## 9. Progress log ← what's done, what's left

- 2026-12-17: spec drafted.
- 2026-12-17: server step: `GET /trips/compare`, `ratingService.totals`, `tripView.js#comparisonViews`, `LIMITS.compareComfortC` in `/me` `plan.fixed`; M77–M80 in architecture §6.19 and `messages.js` (M78/M79 take [min]/[max] from `/me`); architecture §2.3, §3.2, §10, §21 and the route list updated.
- 2026-12-17: client step: `lib/compare.js` (+ tests under 3 time zones), `api/trips.js#compareTrips`, `pages/ComparePage.jsx` (loaded only when opened), `components/compare/` (Compare button with the Plus label and M77, the selection bar, the table), the trip card checkbox, selection on My Trips in the address (`?select=1&trips=`), `PLUS_REQUIRED` → M77 and `VALIDATION_ERROR` → M78 on `compare`, the labels in `messages.js`. Addresses keep plain commas.
