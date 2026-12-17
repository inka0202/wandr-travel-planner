# Forecast alerts

**Status:** done.
**Priority:** Low (brief §3.12; on the "cut first" list in Plan.md)
**Risk level:** full (Plan.md: alerts are a full-risk feature: background job, push, email budget, shared-trip chat)
**Uses shared modules:** PLANS (`plus.alerts`, `LIMITS.alertEmailsPerDay`, and the new `LIMITS.alerts` thresholds from A3); `can()` (`toggleAlerts`: owner, owner on Plus); emailService (`forecastAlert`, priority 3, stops at 150 sent, 1 a day per user). Not quotaService: the runner's Open-Meteo call and web push are outside it (architecture §4); the personal 1-a-day email counter uses its `consumePersonal`/`refundPersonal`. Not the Stripe webhook directly: whether alerts run follows the owner's plan from `planKeyOf()`.

**Builds the waiting [once Alerts] criteria** of the PWA spec (push prompt, sending pushes, P3, P8, M84, M85), group chat (forecast system messages), trip editing (date change with alerts on) and Wandr Plus (the locked alerts control). They are listed in §3 "Waiting criteria from earlier specs" and §7.

## 1. Goal

A trip planned two weeks ago can look very different on the morning of departure: the sunny weekend now has rain, or a storm is coming. Forecast alerts tell the owner when the forecast for their trip changes a lot, so they can move a museum day or pack a jacket without checking the app every day. In a shared trip, the whole group sees the update in the chat.

For the business: alerts are a Plus benefit that works without the user opening Wandr, which reminds them of the value of Plus every time it fires. They also give the PWA's push notifications their only use (PWA spec P3).

## 2. Use cases

- Brief §3.12 Forecast alerts; decision B11 (owner only; push, or at most 1 email a day; chat system message in shared trips; stops when the trip's dates have passed).
- Architecture §1.2 and §1.3 (`toggleAlerts`: owner with Plus), §2.2 (alerts stop on downgrade), §3.1 and §3.2 (owned trips; alert email 1 a day per user, only if push is off), §4 (runner forecast outside quotaService, web push falls back to email), §5 (priority 3, dropped when the budget is out), §6.7 (system message text), §20.2 (job flow).
- UC-3 (the chat shows the system message), UC-4 (the trip page holds the switch).
- PWA spec P3, P8, M84, M85 (push permission is asked when alerts are turned on; notification title = trip title).

**Who gets what**

| Who | Switch | Push / email | Chat system message |
| --- | ------ | ------------ | ------------------- |
| Owner on Plus | ✓ on their owned trips | ✓ push, or the daily digest email | ✓ in their shared trips |
| Owner on Free (never Plus, or downgraded) | Locked, with Plus badge (A4) | — | — |
| Editor, viewer (any plan) | — (no switch) | — | ✓ when the owner has alerts on |
| Link visitor, guest, unverified, Partner | — | — | — |
| Admin | as own plan | as own plan | as own plan |

**Decisions (agreed 2026-12-17)**

| # | Decision |
| - | -------- |
| A1 | **Alerts are off until the owner turns them on**, for every trip (new, old, copies, trips from before an upgrade). Turning them on is also the moment the push permission is asked (PWA P3). |
| A2 | **One digest email a day.** A user whose alerts go by email gets at most one email a day, listing every trip that changed in that run. It counts as 1 email against the personal limit and the email budget. |
| A3 | **Rain alerts need a real jump.** Rain is "expected" at a chance of 60% or more and "not expected" at 40% or less; 41–59% changes nothing. An alert fires only when a trip day moves from one side to the other. This replaces the 50% crossing agreed on 2026-12-02 (architecture §20.2). |
| A4 | **A Free owner sees a locked switch with a Plus badge.** Selecting it opens M86 with **Upgrade to Wandr Plus**, like folders (M74) and comparison (M77). |
| A5 | **Changes are measured against what the owner last heard, not against yesterday.** For each trip day Wandr keeps a reference for each part of the forecast (rain side, daily high, snow, storm): its value at the baseline or at the last alert about that part. Only the part that alerted gets a new reference, so a temperature alert never quietly moves the rain reference. A slow drift (14 °C → 12 → 10 → 9) still alerts once it reaches 5 °C in total, and a gradual 35% → 50% → 65% still alerts at 65%. A baseline of 41–59% counts as "not expected" below 50% and "expected" at 50% or more. The chat of a shared trip has its own references (what the group last heard), so the owner's retry (A12) never posts the same message twice. |
| A6 | **New baseline, no alert,** whenever the comparison would be unfair: when alerts are turned on (or back on), for days added by a date change, for a day that enters the 7-day forecast for the first time, and on the first run after Plus comes back after a downgrade. |
| A7 | **One alert per trip per run.** All of a trip's changes in one run go into one push and one chat message: up to 2 changes in words, then "and [n] more changes" (§5.3). Order: storm, snow, rain, temperature; earliest day first. |
| A8 | **Push first, digest as fallback.** A user with at least one push subscription gets push only. If every push for that user fails in the run because the subscription is gone (404/410, removed), the same run sends the digest email instead. |
| A9 | **Only today and later days are compared**, in the destination's time zone. A day of the trip that has started and is already past is ignored. After the end date the trip leaves the job, and the switch is replaced by M90. |
| A10 | **Downgrade keeps the owner's choice.** The stored setting stays on; the switch shows locked with M87 ("paused"). On upgrade alerts resume with a new baseline (A6), without asking again. |
| A11 | **If the job finds more than 500 locations** (architecture §20.2 cap), the locations of trips starting soonest are checked first; the rest are skipped that day and checked the next day. |
| A12 | **A temporary push failure is retried the next day.** When pushes to a user fail for any other reason (push service down, 429, 5xx, network), no email is sent (avoids push + email) and the owner's references for that trip stay as they were, so the next run detects the change again and pushes it. The chat message of a shared trip still goes out once (its own references, A5). |
| A13 | **Snow replaces rain.** The rain chance includes snow, so when snow changes on a day, that day's rain part is left out of the text (its reference still updates). |
| A14 | **Push subscriptions are kept only while the user has a trip with alerts on.** When the last trip with alerts on is turned off, ends or is deleted, the server deletes all of that user's push subscriptions. A downgraded owner's paused trips (A10) still count as on. Privacy page and requirements §6 are reworded (§5.6). |

## 3. Acceptance criteria

**The switch**

- [ ] When a Plus owner opens one of their trips, then the trip page shows the **Forecast alerts** switch, off by default (A1).
- [ ] When the owner turns it on, then `PATCH /trips/:id/alerts` is sent, the switch shows on, and the toast "Forecast alerts on" appears. The push permission flow (below) runs first when this browser hasn't been asked; the switch stays on whatever the user answers there.
- [ ] When alerts are on, then under the switch: push works on this device → M88; push declined, blocked or unavailable → M84; iOS Safari not installed → M85; the trip starts more than 6 days after today → M89 is added.
- [ ] When the owner turns it off, then no more push, email or chat message is sent for that trip, and the toast "Forecast alerts off" appears. If it was the user's last trip with alerts on, their push subscriptions are deleted on the server (A14).
- [ ] When a Free owner selects the locked switch, then M86 opens with **Upgrade to Wandr Plus** / **Cancel** (A4).
- [ ] Editors, viewers and link visitors never see the switch; the public link page shows nothing about alerts.
- [ ] When the server refuses the change (`PLUS_REQUIRED`, `TRIP_NOT_FOUND`), then the switch returns to its previous state and shows M86 or M21; offline it is disabled with "You're offline."
- [ ] After the trip's end date, the switch is replaced by M90 (A9).
- [ ] After upgrading to Plus, the switch unlocks without logging out (the trip page reads the plan from `/me` and the trip).

**Push permission (PWA spec P3, P8, §5.3 there)**

- [ ] When a Plus owner turns on alerts and the browser hasn't been asked yet, then Wandr first shows its explainer and, on **Allow notifications**, the browser's permission prompt.
- [ ] When the user allows, then the device's subscription is saved (`POST /push/subscriptions`) and alerts are on; the hint shows M88.
- [ ] When the user declines (Wandr's explainer or the browser's), then alerts still turn on and arrive by email (at most 1 a day); the switch shows M84.
- [ ] When notifications are blocked in the browser, then the explainer is not shown again; the switch shows M84.
- [ ] On iOS in Safari (not installed), the explainer is replaced by M85 with **How to install**; alerts still turn on by email.
- [ ] When push isn't available (`PUSH_UNAVAILABLE`, or the browser has no push support), alerts still turn on by email; the switch shows M84.
- [ ] Free, unverified, guest and Partner users are never asked for permission, and neither are editors or viewers.

**The daily check (architecture §20.2)**

- [ ] A trip is checked when: alerts are on, the owner is on Plus, and the trip has days in that location's 7-day forecast that are today or later in the destination's time zone (A9).
- [ ] The first check of a trip day only stores a baseline; nothing is sent (A6).
- [ ] When, on a checked trip day, compared with that day's reference for that part (A5): the rain chance moves from the "not expected" side to ≥ 60% or from the "expected" side to ≤ 40% (A3), or the daily high moves by 5 °C or more, or the weather turns to or from snow, or to or from a storm, then the trip has a change for that day, and only that part's reference is updated.
- [ ] A missing value in the forecast (e.g. no rain chance) changes nothing: that part keeps its reference.
- [ ] Each trip with changes gets one alert per run (A7): push to the owner (title = trip title, body = the alert text, tap → the trip), or, without push, a place in that user's digest email (A2, A8).
- [ ] When the trip is shared (at least one collaborator), then the alert text built from the chat's references is posted as a system message in its chat and shows live to members who have it open; it counts as unread for every member.
- [ ] When the run is repeated the same day with the same forecast, nothing is sent again.
- [ ] When a scheduled run is skipped or late, then the next run compares with the stored references, so a change is reported once, late.
- [ ] Days of a trip with no forecast that day (location failed in the runner) keep their references; nothing is sent for that trip.
- [ ] Changing the trip dates gives the new days a baseline and drops the days no longer in the trip (A6). Turning alerts off and on again starts a new baseline.

**Push delivery (A8, A12)**

- [ ] A subscription that answers 404 or 410 is deleted; if that leaves the user with no working push in the run, the digest email goes out in the same run.
- [ ] Any other push failure sends no email and keeps the owner's references for that trip, so the next run pushes the change again.
- [ ] A push is shown only to the user it was sent for (the service worker's existing `userId` check).

**Email (A2)**

- [ ] A user gets at most one alert email a day (Warsaw day, `LIMITS.alertEmailsPerDay`), only if they have no working push subscription (A8).
- [ ] The email lists every trip of that user that changed in the run, each with its title, dates, the alert text and **Open trip**.
- [ ] If the user's 1 email was already sent today (e.g. a manual second run), later changes that day go by chat only (shared trips) and are not emailed. Their references are still updated, so they are not sent again tomorrow.
- [ ] If the email budget for priority 3 is used up (150 sent, C20), the email is dropped, not queued; chat messages still go out. An email that isn't sent doesn't use up the user's 1 a day.

**Plan changes**

- [ ] When the owner's Plus ends (webhook), alerts stop at once: no push, email or chat message (architecture §2.2). The stored setting stays on and the switch shows M87 (A10).
- [ ] When the owner subscribes again, alerts resume from the next run with a new baseline; no alert is sent about changes during the Free period.

**Push subscriptions (A14)**

- [ ] When a user's last trip with alerts on is turned off, ends or is deleted, their push subscriptions are deleted on the server within a day (at once for turning off).

**Waiting criteria from earlier specs**

- [ ] Group chat **[once Alerts]**: forecast system messages show centred, without a sender, with a weather icon, and the time.
- [ ] Trip editing **[once alerts]**: alerts follow new dates from the next daily run; a date change alone sends no alert.
- [ ] Wandr Plus **[once Alerts]**: the locked forecast alerts control opens M86 with **Upgrade to Wandr Plus**.
- [ ] PWA **[once Alerts]**: the push permission criteria above, sending pushes, P3, P8, M84, M85.

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| Rain chance wobbles 48% → 53% → 49% | Nothing (A3) |
| Rain 35% → 50% → 65% over three days | One alert, on the day it reaches 65% (A5) |
| Baseline 50%, then 95% | No alert (a 41–59% baseline at 50% or more counts as "expected", A5) |
| Baseline 45%, then 62% | "Rain is now expected" (45% counts as "not expected", A5) |
| Rain 70% (expected), a temperature alert fires while rain is 45%, then rain 62% | Nothing about rain: the rain reference stays "expected" (A5) |
| High 14 °C → 11 → 9 | Alert at 9 (5 °C from the reference), then the reference is 9 |
| Day turns snowy at 90% after a dry baseline | "Snow is now expected on …" only (A13) |
| Several days and types change in one trip | One push and one chat message (A7) |
| 3 trips change, user has no push | One digest email with the 3 trips (A2) |
| All push subscriptions expired (404/410) | Removed; the digest email goes out in the same run (A8) |
| Push works on one device, another is expired | Push only; the expired one is removed |
| Push service down (5xx, 429, network) | No email; the owner gets the push on the next run; the chat message goes out once (A12) |
| Alerts on, trip starts in 3 weeks | Switch on with M89; checks start when the start is 6 days away |
| Trip in progress | Only today and later days are compared (A9) |
| Trip ended | Not checked; switch replaced by M90 |
| Trip deleted | Not checked; nothing sent. A notification tapped later shows M21 |
| Trip without a stored time zone (older trips) | Checked with the time zone Open-Meteo picks for the location |
| Owner removes all collaborators | No chat message; push or email continues |
| A regular trip becomes shared while alerts are on | The chat's first check stores a baseline; chat messages start from the next change |
| Collaborator turned off notifications in the browser | Not relevant: collaborators only get the chat message |
| Shared trip, owner downgraded | Alerts stop (no chat message either), so a read-only chat never gets new system messages |
| Owner deletes their account | Owned trips are deleted (architecture §2.1); no alerts |
| Owner turns off alerts on their last trip | Push subscriptions deleted on the server (A14); turning alerts on again subscribes the device again |
| Owner has 100 trips with alerts in the same city | One forecast call for that location (grouped by location, architecture §20.2) |
| More than 500 locations in one run | Soonest trips first, the rest the next day (A11) |
| GitHub skips or delays the run | Best effort (brief §3.12); the next run catches up once |
| Open-Meteo fails for a location | That location is skipped today; references unchanged |
| Email budget used up / 1 email already sent today | Email dropped; chat message still sent; references updated (no repeat tomorrow) |
| Brevo down | Email not sent; not retried (priority 3 is never queued, §5); the personal counter is refunded |
| Toggle while the job is saving the same trip | The job's save is skipped when alerts were turned off or on again since it loaded the trip |
| Offline when toggling | Switch disabled, "You're offline." |
| Two tabs toggle at once | Last write wins; the switch reloads its state with the trip |
| Mobile (≤ 375 px) | Switch and its hint on one row under the forecast; hint wraps; touch target ≥ 44 px |
| Search or AI limits reached | No effect: alerts use no search, AI or OpenTripMap quota |
| Gemini, OpenTripMap or geocoding budget used up | No effect |

## 5. Interface and copy

### 5.1 Trip page (owner)

In the forecast area, under the daily forecast: a switch labelled **Forecast alerts**, with a hint line under it.

| State | Switch | Hint |
| ----- | ------ | ---- |
| Plus, off | off | We'll tell you when the forecast for this trip changes a lot. |
| Plus, on, push works here | on | M88 |
| Plus, on, push declined, blocked or unavailable | on | M84 (PWA spec) |
| Plus, on, iOS Safari not installed | on | M85 (PWA spec) — **How to install** |
| Plus, on, start more than 6 days after today | on | M88 / M84 / M85, then M89 |
| Free, never on | locked, **Plus** badge | — (selecting opens M86) |
| Free, was on before the downgrade | locked, **Plus** badge | M87 |
| Trip ended | hidden | M90 |

Accessible name of the switch: "Forecast alerts for this trip".

### 5.2 Notifications and chat

- **Push:** title = trip title (PWA P8); body = the alert text (§5.3). Tap → `/trips/:id`.
- **Chat:** a system message (no sender name), centred, with a weather icon and the time, with the same alert text.

### 5.3 Alert text

Built from parts; [day] is the trip date in en-US, "Sat, Dec 14" (architecture §6.7); temperatures are whole °C.

| Change | Part |
| ------ | ---- |
| Rain now expected / not expected | rain is now expected on [day] · rain is no longer expected on [day] |
| Snow | snow is now expected on [day] · snow is no longer expected on [day] |
| Storm | storms are now expected on [day] · storms are no longer expected on [day] |
| Temperature | it will be [n]° warmer on [day] (high [t] °C) · it will be [n]° colder on [day] (high [t] °C) |

Joined (A7):

- 1 change: "Forecast update: rain is now expected on Sat, Dec 14." (architecture §6.7, word for word)
- 2 changes: "Forecast update: storms are now expected on Sat, Dec 14, and it will be 6° colder on Sun, Dec 15 (high 4 °C)."
- 3 changes: "Forecast update: storms are now expected on Sat, Dec 14, rain is now expected on Sun, Dec 15, and 1 more change."
- 4 or more: "Forecast update: storms are now expected on Sat, Dec 14, rain is now expected on Sun, Dec 15, and [n] more changes."

### 5.4 Digest email

- **Subject:** one trip: Forecast update for "[Trip title]" · several: Forecast updates for [n] of your trips
- **Body:** per trip: **[Trip title]** · [start date] – [end date] · the alert text · **Open trip**
- **Footer:** You're getting this because forecast alerts are on for these trips and notifications are off on your devices. To stop them, turn off Forecast alerts on the trip page.
- Plain text + simple HTML, English (architecture §16.1). Trip titles are the user's own; no other user input in the email.

### 5.5 Messages

Reused word for word: M21, M43, "Forecast update: …" (§6.7), "Upgrade to Wandr Plus", "You're offline.", **Cancel**, **How to install**, and from the PWA spec: M84, M85, the explainer (**Get forecast alerts on this device?** · We'll send a notification when the forecast for this trip changes a lot. You can turn it off anytime. · **Allow notifications** / **Not now**).

New in architecture §6.21, together with M84 and M85 (which the PWA spec left for this feature):

| ID | When | Text |
| -- | ---- | ---- |
| M86 | Free owner selects the locked switch, or `PLUS_REQUIRED` — **Upgrade to Wandr Plus** / **Cancel** | Forecast alerts are a Wandr Plus feature |
| M87 | Free owner, alerts were on before the downgrade | Alerts are paused while you're on the Free plan. They start again when you upgrade. |
| M88 | Alerts on, push works on this device | On. We'll send a notification to this device when the forecast changes a lot. |
| M89 | Alerts on, start more than 6 days after today | We'll start checking 7 days before your trip. |
| M90 | Trip ended | This trip has ended, so alerts have stopped. |
| — | Switch label, badge, accessible name | **Forecast alerts** · Plus · Forecast alerts for this trip |
| — | Hint, Plus owner, off | We'll tell you when the forecast for this trip changes a lot. |
| — | Toasts | Forecast alerts on · Forecast alerts off |
| — | Alert text parts and joins | §5.3 |
| — | Digest email | §5.4 |

### 5.6 Privacy page and requirements (A14)

"How long we keep it", push subscription — today: "until you turn alerts off, log out on that device, or delete your account". New: "Your push subscription: until none of your trips has forecast alerts on, you log out on that device, or you delete your account." Requirements §6 row "Push subscription": "Until no trip of the user has alerts on, logout on that device, or account deletion".

## 6. Out of scope (what we are NOT doing now)

- Alerts for collaborators (push or email); they get the chat message only (B11).
- Alerts on Free, or a trial of alerts.
- User-chosen thresholds, wind or UV alerts, alerts more than 7 days ahead.
- Quiet hours, choosing push or email per trip, a list of past alerts outside the chat.
- Retrying a dropped email the next day; SMS.
- An alert right after turning on (the first run only stores a baseline).
- An alerts switch on My Trips cards or a bulk "turn on for all trips".
- One-click unsubscribe links in the email (the footer points to the trip page).
- The admin panel's "last job run" (architecture §20): the admin panel doesn't exist yet.
- The maintenance workflow (`POST /jobs/maintenance`): it belongs to Partner placements; this feature builds the job routes, token and limiter it will reuse.

## 7. Technical plan

Checked against the code on 2026-12-17: `Trip.alerts` has only `enabled` (default false) and the partial index `{ 'alerts.enabled': 1, endDate: 1 }`; `can.js#toggleAlerts` exists (owner + `ownerPlan === 'plus'`, else 403 `PLUS_REQUIRED`); `PLANS.plus.alerts: true`, `LIMITS.alertEmailsPerDay: 1`, `BUDGETS.email.stopAfter[3]: 150`; `pushService` has `subscribe`/`unsubscribe` only, no `web-push`; there are no job routes, `scripts/jobs/`, `alerts.yml` or `JOBS_TOKEN`; `chatService.send` writes user messages only; `Message.kind` already allows `system` with `sender: null`, and the client's `MessageList` renders `SystemMessage`; the service worker shows `{ userId, tripId, title, body }` only when `userId` matches; `normalizeForecast` turns a missing rain chance into 0; `destination.timezone` is optional; `express.json` is limited to 100 kb; `PLUS_REQUIRED` maps to M77 or M12 in `messages.js`; M84 and M85 are not yet in architecture §6 or `messages.js`.

**Server (`feature/forecast-alerts`, merges first)**

- **Model:** `Trip.alerts` becomes `{ enabled, since, planRef, days: [{ date, owner, chat }], lastCheckedAt }`. `since` (Date) is set on every turn on; `planRef` is the owner's `stripe.subscriptionId` at the last run (A6 "Plus comes back": a different id drops all references); `owner` and `chat` are `{ rain, tempMax, snow, storm }` references (A5; `rain` is a Boolean side, each part absent until its baseline), `chat` only on shared trips. This replaces `lastDaily` in architecture §9.2. No migration: every trip has `enabled: false` and no days; `npm run indexes` reports nothing new.
- **Limits:** `LIMITS.alerts: { rainExpectedPct: 60, rainNotExpectedPct: 40, rainBaselineSplitPct: 50, tempDeltaC: 5, maxLocations: 500, changesInWords: 2, pushTtlHours: 24 }` (rows in architecture §3.2). Snow and storm WMO code sets beside `WMO_CODES` in `utils/weatherCodeMap.js` (snow 71, 73, 75, 77, 85, 86; storm 95, 96, 99).
- **Pure rules:** `utils/alertRules.js`: `compareDay(reference, day)` → `{ reference, changes }` per part (A3, A5, A13; a missing value keeps the part), `alertText(changes)` (§5.3, order and joins of A7), `tripDaysToCheck(trip, forecastDates)` (A9: dates in both). Unit-tested like `tripDates`, under several `TZ` values.
- **Turning alerts on and off:** `PATCH /trips/:id/alerts { enabled }` (`tripLimiter` → `verifyJWT` router-wide → validator → `requireTripAccess('toggleAlerts')`, `controllers/alerts.controller.js`) → `alertService.toggle` → `tripService.setAlerts`: one conditional update; on → `{ enabled: true, since: now, days: [], planRef: null }`, off → `{ enabled: false, days: [] }`; no `version` bump (architecture §14). An ended trip → 409 `TRIP_ENDED`. Off → if the owner has no other trip with alerts on and not ended, `pushService.removeAll(userId)` (A14). Returns the `alerts` view below.
- **Trip view:** `services/alertView.js#alertSummary` (no env, so `trip.controller` stays importable without it, like `aiView`); `GET /trips/:id` adds `alerts` for the owner only: `{ enabled, canToggle, deniedCode, window: 'before' | 'checking' | 'ended' }` (`canToggle`/`deniedCode` from `can(toggleAlerts)`; `window` from the dates and `destination.timezone` through `days.js#dayKey`, UTC without one). Others get `alerts: null`, so the client never decides from the plan.
- **Job routes:** `routes/jobs.routes.js` under `/api/jobs`, mounted in `app.js` before the global `express.json` with its own `express.json({ limit: '512kb' })` (500 locations × 7 days). `middleware/requireJobToken.js` (architecture §20.1: SHA-256 + `timingSafeEqual`; `JOBS_TOKEN` unset → 404), `jobsLimiter` (`BURST.jobs`: 30 an hour per IP, before the token check, so guesses count too). No CORS change: server to server.
  - `GET /jobs/alerts/locations` → `alertService.locations()`: `tripService.alertCandidates(today)` (alerts on, `endDate ≥ today − 1` and `startDate ≤ today + 7` in UTC, loose; owners loaded for `planKeyOf` = `plus`), grouped by `latitude/longitude` to 2 decimals + time zone (`auto` without one), sorted by the soonest start, cut at `LIMITS.alerts.maxLocations` (A11). Answers `{ locations: [{ key, latitude, longitude, timezone }] }`, no user data.
  - `POST /jobs/alerts/forecasts { forecasts: [{ key, daily }] }` → `alertService.run(forecasts)`, each forecast checked like the AI forecast (`utils/aiForecast.js#checkForecast`, invalid ones skipped). Answers counts only: `{ trips, alerts, pushes, emails, chatMessages }`.
- **`services/alertService.js#run`:**
  1. Loads the candidate trips at those keys, drops owners not on Plus, compares every trip day with `utils/alertRules.js`: owner references, and chat references when the trip has collaborators. A trip whose `planRef` differs drops its days first (A6).
  2. Groups changed trips by owner. Push through `pushService.send(userId, payload)` (`{ userId, tripId, title, body }`, TTL `pushTtlHours`), which returns `{ delivered, gone, failed }` and deletes gone subscriptions.
  3. Delivered → owner references saved. Every subscription gone (or none) → the trip joins that owner's digest. Otherwise (A12) → the owner's references are kept for that trip.
  4. Digest: `consumePersonal({ metric: 'alertEmail', subject: userId, limit: LIMITS.alertEmailsPerDay })` once per owner, then `emailService.send({ priority: 3, template: 'forecastAlert', to, data: { trips } })`; `sent: false` → `refundPersonal`. Sent or not, those owner references are saved (spec §3 Email).
  5. Shared trips with chat changes: `chatService.postSystem({ tripId, text })` → `realtime.chatMessage`; chat references saved.
  6. Saves each trip with one conditional update on `{ _id, 'alerts.enabled': true, 'alerts.since': loaded since }`, so a toggle during the run wins.
  7. Ends with `pushService.removeUnused(ownerIdsWithAlertsOn)` (A14 for trips that ended or were deleted), and logs one `[jobs] alerts` line with counts only.
- **Push sending:** `web-push` (approved in architecture §23) behind `services/pushProvider.js`, only used by `pushService` (guard test). `VAPID_PRIVATE_KEY` lazy in `config/env.js`; the VAPID subject is the first `https://` origin in `CLIENT_ORIGIN` (web-push accepts only `https:` or `mailto:`), so there is no `VAPID_SUBJECT` variable (architecture §22); without one, as in local development, push counts as off and alerts go by email; without keys `send` answers `{ delivered: 0, gone: 0, failed: 0, unavailable: true }`, which counts as "no push" → digest. `WebPushError` 404/410 → gone; anything else → failed. No endpoint or key is ever logged.
- **Guards kept:** Trip model only through `tripService` (`setAlerts`, `alertCandidates`, `saveAlertState`, `hasLiveAlerts`), Message only through `chatService` (`postSystem`), `pushSubscriptions` only through `pushService`.
- **Email template:** `emails/forecastAlert.js` (`{ trips: [{ title, startDate, endDate, text, url }] }` → §5.4 subject/text/html, titles through `escapeHtml`).
- **Runner:** `server/scripts/jobs/alerts.js` (exports `runAlerts` for its test) (Node 22 `fetch`, no dependencies): locations → Open-Meteo with `FORECAST_PARAMS` (~1 request/s, failures skipped) → one POST; 30 s per request and one retry on a network error or 5xx; prints counts only. `.github/workflows/alerts.yml` (`0 4 * * *` + `workflow_dispatch`), secret `JOBS_TOKEN`, variable `API_BASE_URL` (architecture §22).
- **Errors:** `TRIP_ENDED` added; `PLUS_REQUIRED` and `TRIP_NOT_FOUND` as today.

**Client (after the server is live)**

- `api/trips.js#setTripAlerts(id, enabled)` → the `alerts` view. `api/push.js`: `getPushKey`, `saveSubscription`.
- `lib/push.js` (pure): `pushMode({ supported, permission, ios, standalone, subscribed })` → `works | ask | declined | blocked | install`, and the hint for §5.1. `hooks/usePushSubscription`: `/push/key` → `pushManager.subscribe` → `POST /push/subscriptions` (sent again on every turn on, since A14 may have removed it on the server); `PUSH_UNAVAILABLE` → `declined`.
- `components/alerts/ForecastAlertsSwitch` (switch, Plus badge, hint, `PushExplainer` dialog, iOS `InstallSheet` reused from the PWA) under the forecast on `TripPage`, owner only, from `trip.alerts`. Optimistic toggle with rollback; `PLUS_REQUIRED` → M86 with `UpgradeButton`; `TRIP_NOT_FOUND` → My Trips with M21; `TRIP_ENDED` → reload (M90); offline disabled with "You're offline."; toasts through `ui/Toast`.
- `messages.js`: M84–M90, labels, toasts, explainer; `errorMessage` gets `on: 'alerts'` for `PLUS_REQUIRED` → M86.
- `SystemMessage`: centred, weather icon, time (group chat **[once Alerts]**).
- Privacy page wording (§5.6).

**Work other features left for this one**

- `pwa.md` **[once Alerts]**: the explainer, subscribing, M84, M85, sending pushes, P3, P8.
- `group-chat.md` **[once Alerts]**: forecast system messages, manual test 12.
- `trip-editing.md` **[once alerts]**: a date change gives new days a baseline (built into the job: references are kept by date and only for the trip's days).
- `wandr-plus.md` **[once Alerts]**: the locked alerts control.

**Docs in the same branch**

- Architecture: §6.21 with M84–M90 and the labels (with `messages.js` in the same commit); §3.2 rows for `LIMITS.alerts`; §9.2 `alerts` field; §20.2 rewritten (40/60 rain rule, references per part, A7, A8, A12, A13, A14, conditional save); §22 `VAPID_PRIVATE_KEY`, subject from `CLIENT_ORIGIN` (`JOBS_TOKEN` is already listed); §8.3 `GET /trips/:id` `alerts`; error code `TRIP_ENDED`.
- Requirements §6 push subscription row (§5.6).
- Project notes: job routes, `alertService`, `pushProvider`.
- Progress logs of the four specs above.

## 8. How to test

**Automated:**

- Unit (`utils/alertRules.js`, pure): baseline only on first sight; A3 rain table (48→53→49 nothing; 35→50→65 one alert; baseline 50→95 nothing; 45→62 alert; 70→45 nothing; 70→35 "no longer"); a temperature alert leaves the rain reference alone; temperature drift to 5 °C; snow and storm on and off; snow replaces rain on the same day; a missing value keeps the reference; past days ignored; text joining for 1, 2, 3 ("1 more change") and 5 changes, order storm > snow > rain > temperature, earliest day first. Run under several `TZ` values.
- Integration (`POST /jobs/alerts/forecasts` with stubbed push and email behind the fetch guard): Plus owner with push → one push per trip, no email; without push → one digest for 3 trips; all subscriptions 410 → removed, digest sent; push 503 → no email, references kept, pushed on the next run, chat message not repeated; second run same day → nothing; shared trip → system message stored and emitted; owner on Free → nothing; Plus back with a new subscription id → baseline only; alerts off → nothing; toggle during the run → the toggle wins; email budget at 150 → no email, chat still; personal email used → no second email; Brevo refuses → counter refunded.
- `requireJobToken`: no token, wrong token, unset `JOBS_TOKEN` → 404; limiter.
- Locations endpoint: only Plus owners' trips, alerts on, in the window; grouping by 2 decimals + time zone; soonest first above 500; no user data in the answer.
- `PATCH /trips/:id/alerts`: owner Plus, owner Free (403 `PLUS_REQUIRED`), editor, viewer, link visitor, stranger (404), ended trip (409); turning off the last trip removes push subscriptions. `can.table.test.js` rows for `toggleAlerts` already cover roles × plans.
- Guard tests: `pushProvider` only from `pushService`, Message and Trip guards still pass.
- Client: `lib/push.js` states, switch states from §5.1, M84–M90 exist, `PLUS_REQUIRED` with `on: 'alerts'` → M86.

**Manual:**

1. Plus owner turns on alerts (push allowed) on a trip starting in 3 days → M88. Run the workflow (`workflow_dispatch`): nothing sent (baseline).
2. Change the stored references in the test database so tomorrow looks dry, run again → one notification with the trip title; tap opens the trip.
3. Same on a shared trip → system message in the chat for a collaborator in another browser, unread badge on My Trips.
4. Decline push → M84; run with changes on two trips → one digest email listing both.
5. Cancel Plus in Stripe test mode until the webhook ends it → switch locked with M87, run → nothing. Upgrade again → next run stores a baseline only.
6. Free owner → locked switch → M86 → plan picker.
7. Trip that ended yesterday → M90; trip 3 weeks ahead → M89.
8. Turn alerts off on the last trip → the user's push subscriptions are gone in the database.
9. 375 px: switch and hint readable, target ≥ 44 px.

## 9. Progress log ← what's done, what's left

- 2026-12-17: spec drafted.
- 2026-12-17 server: `Trip.alerts` references (no migration, no new index), `LIMITS.alerts`, snow and storm codes, pure `utils/alertRules.js`, `PATCH /trips/:id/alerts` and `GET /trips/:id` `alerts` (`alertView`), `services/alertService.js` (locations, run, toggle), `pushProvider` (`web-push` 3.6.7) with `pushService.send/removeAll/removeUnused`, `chatService.postSystem`, `forecastAlert` email (date range shared with `tripShared` in `emails/dates.js`), job routes with `requireJobToken` and `jobsLimiter` (own 512 kb JSON limit), runner `server/scripts/jobs/alerts.js`, `.github/workflows/alerts.yml`, `VAPID_PRIVATE_KEY` and `JOBS_TOKEN` in `.env.example`. Tests: `alertRules`, `api.alerts`, `api.alertsUnconfigured`, `forecastAlertEmail`, `alertsRunner`, web-push guard. Next: client, after the server is live (Render: `VAPID_PRIVATE_KEY`, `JOBS_TOKEN`; GitHub: secret `JOBS_TOKEN`, variable `API_BASE_URL`).
- 2026-12-17 server fix: `tripView` sent the raw `trip.alerts` (references and `planRef`, the owner's Stripe subscription ID) to every member in `GET /trips`, `GET /trips/:id` and `PATCH /trips/:id`; `alerts` is now in `HIDDEN` (the owner gets only the `alerts` summary), with a test. Merges before the client.
- 2026-12-17 client: `components/alerts/ForecastAlertsSwitch` under the forecast on the trip page (owner only; switch, Plus badge, hints M84–M90, explainer, M86 with **Upgrade to Wandr Plus**, **How to install** with the PWA's `InstallSteps`, toasts, offline disabled; optimistic, rolls back on an error), `hooks/usePushDevice` (permission, subscription, `connect`), pure `lib/alerts.js` (`pushState`, `switchState`, `alertHints`, `keyBytes`), `api/push.js`, `api/trips.js#setTripAlerts`, `PLUS_REQUIRED` with `on: 'alerts'` → M86 and `TRIP_ENDED` → M90, privacy page wording (§5.6). A trip opened from an offline copy shows no switch (decision 0007 copies keep only the trip and `access`).
- 2026-12-17: Featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`), so the maintenance workflow (§6) is not planned; the job routes serve alerts only.
