# Wandr — Architecture

# Part 1: what (functional)

**Status:** part 1 draft for review (2026-12-02)
**Lives in the repo as:** `docs/architecture.md`
**Sources:** the brief, the use cases, `docs/requirements.md`.

---

## 0. Shared building blocks

Every feature uses these. None of them is duplicated inside a feature.

| Block              | What it owns                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PLANS**          | Every per-plan number in §3. No limit is written anywhere else. The client gets the user's plan and limits from the server.                                                                                                |
| **quotaService**   | Every server-side call that uses a provider quota (§4): plan → personal daily limit (where the feature has one) → cache → global daily budget. Browser calls to the Open-Meteo forecast and map tiles are outside it.     |
| **can()**          | Every access decision, for REST and chat alike, using the matrices in §1. The client only hides buttons.                                                                                                                   |
| **emailService**   | Every email, sent by the priorities in §5, within the daily email budget.                                                                                                                                                  |
| **Stripe webhook** | The only thing that changes a user's plan or a placement's payment state.                                                                                                                                                  |
| **Messages**       | The standard user-facing texts in §6. Specs reuse them word for word.                                                                                                                                                      |

All daily limits and budgets reset at **midnight, Warsaw time** (NFR-L3), with one exception: the global Gemini budget resets when Google's own quota does, at midnight Pacific time (9:00 Warsaw time for most of the year) (C11). Users' own AI message limits still reset at midnight Warsaw time.

---

## 1. Roles and permissions

Access depends on three things, checked together by `can()`:

1. **Account type**: who the user is (§1.1, §1.2).
2. **Trip role**: what the user is in one trip (§1.3).
3. **The trip owner's plan**: whether the trip is frozen (§2).

### 1.1 Account types

| Type           | Who                                                                                  | How it starts and ends                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Guest**      | Not logged in                                                                        | Counted per device (draft) and per IP (searches, as a keyed hash, D6)                                                                        |
| **Unverified** | Registered, email not confirmed. Applies to user and Partner sign-ups (C1)           | Becomes Free (user sign-up) or Partner (partner sign-up) when the email is confirmed                                                         |
| **Free**       | Verified user without an active subscription                                         | Default after confirming. Returns here when Stripe ends a subscription                                                                  |
| **Plus**       | Verified user with a subscription Stripe still treats as active                      | Starts when the webhook confirms payment. Stays Plus after cancelling (until the period ends) and while Stripe retries a failed payment |
| **Partner**    | Attraction or tourism office, from the separate "Register as a partner" sign-up | Partner from the start. No trips, can't join trips, can't buy Plus (C2)                                                                       |
| **Admin**      | Set by hand in the database, no UI                                              | A flag on an existing verified user account. It adds the admin panel only; everything else follows the account's plan (C3)                   |

### 1.2 What each account type can do

✓ = allowed. — = not allowed. Numbers come from PLANS (§3).

| Capability                                  | Guest                | Unverified                 | Free                             | Plus                                               | Partner         | Admin (extra)                                                         |
| ------------------------------------------- | -------------------- | -------------------------- | -------------------------------- | -------------------------------------------------- | --------------- | --------------------------------------------------------------------- |
| Search: weather, forecast, attractions, map | 30/day per IP        | 30/day                     | 60/day                           | 150/day                                            | 60/day          | as own plan                                                           |
| See ratings and reviews                     | ✓                    | ✓                          | ✓                                | ✓                                                  | ✓               |                                                                       |
| Rate and review attractions                 | —                    | — (M10)                    | ✓                                | ✓                                                  | —               |                                                                       |
| Keep an unsaved draft on the device         | ✓ 1 per device | ✓ until verified (UC-1 E1) | —                                | —                                                  | —               |                                                                       |
| Save own trips                              | —                    | — (M9)                     | 2 by hand + 1 with AI            | 100 (fair use)                                     | —               |                                                                       |
| Open a public link                          | ✓                    | ✓                          | ✓                                | ✓                                                  | ✓               |                                                                       |
| Save a copy from a public link              | after login          | — (M9)                     | ✓ counts as by hand              | ✓                                                  | — (M18)         |                                                                       |
| Be added to someone's trip                  | —                    | — (M16)                    | ✓                                | ✓                                                  | — (M17)         |                                                                       |
| Share own trips (invite, roles, link)       | —                    | —                          | — (M12)                          | ✓                                                  | —               |                                                                       |
| Group chat                                  | —                    | —                          | as a trip member (§1.3)          | as a trip member (§1.3)                            | —               |                                                                       |
| AI assistant                                | —                    | —                          | own AI trip only, 5 messages/day | every AI trip they own or edit, 25 messages/day | —               |                                                                       |
| "Plan with AI" prompt after search     | —                    | —                          | large popup if the AI slot is empty | small prompt                                    | —               |                                                                       |
| Trip folders                                | —                    | —                          | — (hidden after downgrade)       | ✓ own and shared trips                       | —               |                                                                       |
| Destination comparison                      | —                    | —                          | —                                | ✓ 2–3 trips, own or shared                         | —               |                                                                       |
| Forecast alerts                             | —                    | —                          | —                                | ✓ owned trips only                           | —               |                                                                       |
| Buy Wandr Plus                              | —                    | — (M11)                    | ✓                                | manage on billing page                             | —               |                                                                       |
| Buy a featured placement                    | —                    | — (M11)                    | —                                | —                                                  | ✓               |                                                                       |
| Placement statistics and trend reports      | —                    | — (C1)                     | —                                | —                                                  | ✓ any city |                                                                       |
| Account settings: change password, delete   | —                    | ✓                          | ✓                                | ✓                                                  | ✓               |                                                                       |
| Install the app (PWA)                       | ✓                    | ✓                          | ✓                                | ✓                                                  | ✓               |                                                                       |
| Admin panel                                 | —                    | —                          | —                                | —                                                  | —               | ✓ usage per budget, approve or reject placements, end a live placement (C15) |

An admin can't open other people's trips, chats or AI conversations (C3).

### 1.3 Trip roles

A trip has one **owner** and up to 7 **collaborators** (editors or viewers), so at most 8 members. A **link visitor** is anyone who opens the public link and isn't a member. Trip roles don't depend on the member's own plan, except where a cell says so.

This table is for a trip whose owner has Plus. §2.2 shows what changes when the owner's Plus ends.

| Action                                         | Owner                   | Editor                         | Viewer                   | Link visitor                                            |
| ---------------------------------------------- | ----------------------- | ------------------------------ | ------------------------ | ------------------------------------------------------- |
| View the trip                                  | ✓ everything            | ✓ everything                   | ✓ everything             | ✓ title, dates, attractions, forecast and rating averages only (C16) |
| Edit title, dates, notes, attractions, order   | ✓                       | ✓                              | — (M23)                  | —                                                       |
| Search to add attractions                      | ✓ own search limit      | ✓ own search limit             | —                        | —                                                       |
| Delete the trip                                | ✓                       | —                              | —                        | —                                                       |
| Invite, change roles, create a link            | ✓ (needs Plus)          | —                              | —                        | —                                                       |
| Remove a collaborator, revoke the link         | ✓ always                | —                              | —                        | —                                                       |
| Leave the trip                                 | —                       | ✓ always                  | ✓ always            | —                                                       |
| Read the chat                                  | ✓                       | ✓                              | ✓                        | —                                                       |
| Send chat messages                             | ✓                       | ✓                              | ✓                        | —                                                       |
| Read the AI conversation                       | ✓                       | ✓                              | ✓                        | —                                                       |
| Send AI messages                          | ✓ if own allowance (§3) | ✓ only if the editor has Plus  | — (M33)                  | —                                                       |
| Turn forecast alerts on or off                 | ✓ (needs Plus)          | —                              | —                        | —                                                       |
| Put the trip in own folder, compare it         | ✓ (needs Plus)          | ✓ if the editor has Plus | ✓ if the viewer has Plus | —                                                       |
| Save a copy                                    | —                       | — (C17)                        | — (C17)                  | ✓ after login, verified, within own limit               |
| "New" badge in My Trips until first opened     | —                       | ✓                              | ✓                        | —                                                       |

**The public link page** shows the trip as if it were a Free trip created by hand: title, dates, the ordered attractions and the forecast, plus each attraction's rating average and count (public data, not part of the trip). No reviews, no rating, no notes, no members, no chat, no AI conversation, no sharing controls. "Save a copy" copies exactly what the page shows (C16).

**Actions `can()` decides** (the list specs and tests refer to): `view`, `edit`, `delete`, `share` (invite, change role, create link), `removeMember`, `revokeLink`, `leave`, `readChat`, `sendChat`, `readAI`, `sendAI`, `makeAi`, `copy`, `toggleAlerts`, `fileInFolder`, `compare`. Ratings, placements, reports and the admin panel are checked by account type (§1.2), not by trip.

A denied action looks the same whether the trip exists or not (UC-2 E7): M20.

---

## 2. When Wandr Plus ends

### 2.1 When it happens

| Event                                  | What happens                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| The user cancels                       | Plus stays until the end of the paid period. Billing shows M28. Nothing freezes yet                                                                  |
| A renewal fails                        | Plus stays while Stripe retries. Banner M29. Nothing freezes yet                                                                                     |
| Stripe ends the subscription (webhook) | The user moves to Free and everything in §2.2–§2.3 applies at once                                                                                   |
| The user deletes their account         | The subscription is cancelled at once, no refund. Owned trips are deleted (members see M21); shared trips are left (messages become "Deleted user") |
| The user subscribes again              | Everything frozen comes back as it was. Nothing was deleted                                                                                          |

### 2.2 What freezes in the user's own account and owned trips

| Area                 | After Plus ends                                                                                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search               | 60 a day from the next search                                                                                                                                                                                                                                                          |
| Owned trips     | All kept. The **2 oldest trips created by hand** (copies included) and the **oldest trip created with AI** that still exist are editable; the rest are read-only (M27). After a deletion, the next-oldest trip becomes editable at once (C4). The user can't save new trips while over the Free limit (M8). Deleting any trip is always allowed |
| Shared trips    | Sharing is frozen. Collaborators keep the trip and their roles; editors can only view (M26); the public link keeps working. The owner can't invite, change roles or create a link (M24), but can still remove collaborators and revoke the link. Collaborators can still leave         |
| Chat            | Read-only for every member of every trip the user owns (M25). History kept                                                                                                                                                                                                             |
| AI assistant    | Free limits: 5 messages a day, only in the editable AI trip that user owns. In all other trips the conversation stays readable and the input is closed (M32)                                                                                                                                        |
| Folders         | Hidden, not deleted (M30). All trips show in one list. On upgrade they come back; trips outside folders sit in "Unsorted"                                                                                                                                                              |
| Comparison      | Stops                                                                                                                                                                                                                                                                                  |
| Forecast alerts | Stop: no push, no email, no chat system message                                                                                                                                                                                                                                        |

**Example (C4):** a downgraded user owns 5 trips by hand (T1 oldest … T5 newest) and 2 AI trips (AI1, AI2). T1, T2 and AI1 are editable. They delete T1: now T2 and T3 are editable. They delete AI1: AI2 becomes editable and the assistant works there. They still own 4 trips by hand, so they can't save a new one by hand until they delete 3 more (to get under 2), and with AI2 the AI slot is full.

A trip that fits the Free limit and is shared: the **owner** can edit it, **editors** can only view it, and the chat is read-only.

### 2.3 What changes in other people's trips

The user's access to trips other people own depends on **those owners'** plans, not on the user's. After the user's own Plus ends:

- Their roles in other trips don't change. An editor in a Plus owner's trip can still edit and chat.
- They can no longer send AI messages there (a Free allowance only works in the user's own AI trip).
- Their folders are hidden with every trip in them, shared ones included; nothing is cleared, so on upgrade shared trips are back in their folders (§2.2, decided 2026-12-16). Comparison stops, shared trips included; comparisons are not stored, so nothing is lost (comparison spec K1).

---

## 3. Plan limits (the future PLANS configuration)

### 3.1 Per plan

| Limit                                      | Guest                  | Unverified | Free                  | Plus                                     | Partner    |
| ------------------------------------------ | ---------------------- | ---------- | --------------------- | ---------------------------------------- | ---------- |
| Searches a day                             | 30 per IP              | 30         | 60                    | 150                                      | 60         |
| Owned trips created by hand (copies count) | 0                      | 0          | 2                     | within 100                               | 0          |
| Owned trips created with AI                | 0                      | 0          | 1                     | within 100                               | 0          |
| Owned trips in total                       | 0 (1 draft per device) | 0          | 3                     | 100 (fair use, M7)                       | 0          |
| Can share (invite, link)                   | —                      | —          | —                     | ✓, one public link per trip (C5)         | —          |
| Members per trip, owner included           | —                      | —          | —                     | 8 (7 collaborators)                      | —          |
| AI messages a day                          | 0                      | 0          | 5                     | 25                                       | 0          |
| Where the AI assistant works               | —                      | —          | the one owned AI trip | every AI trip they own or edit (the owner turns a regular trip into one) | —          |
| Folders                                    | —                      | —          | —                     | ✓ no number limit; a trip is in at most one folder (C6) | — |
| Trips in a comparison                      | —                      | —          | —                     | 2–3                                      | —          |
| Forecast alerts                            | —                      | —          | —                     | ✓ owned trips; email at most 1 a day     | —          |
| Can buy                                    | —                      | —          | Plus                  | —                                        | placements |

Only **owned** trips count; trips shared with the user never do. How a trip was made is recorded at saving; the only change allowed is one way, by the owner: a regular trip becomes an AI trip (`POST /trips/:id/ai`, decided 2026-12-16), on Plus any time, on Free only while the AI slot is free, which also frees a regular slot. **"Plan with AI" saves the AI trip at once** (C10): a Free user's AI slot is used from that moment, even if they try the assistant and give up, and frees up only when that trip is deleted. The popup says so before they confirm.

### 3.2 Fixed limits (the same for everyone)

| Limit                           | Value                                                                                        | Source     |
| ------------------------------- | -------------------------------------------------------------------------------------------- | ---------- |
| Chat message length             | 1,000 characters                                                                             | Brief 3.14 |
| AI message length               | 2,000 characters                                                                             | Decided 2026-12-02 |
| Review length                   | 500 characters; 1 rating per user per attraction                                             | Brief 3.5  |
| Verification link               | 24 hours, single use                                                                         | Brief 3.1  |
| Password reset link             | 30 minutes, single use                                                                       | Brief 3.2  |
| Featured placement              | €20 (VAT incl.), one city, 30 days **from approval**, one-time payment                       | C12         |
| Places per city                 | 3, counting live placements **and** placements waiting for approval                          | C12     |
| Admin review window             | 7 days from payment; not reviewed in time → refunded automatically, the place frees up       | C13        |
| Placement reminder email        | 3 days before the end; tried again each day if the email budget is out (C22, C23)            | **New** |
| Alert email                     | at most 1 a day per user (one digest of every changed trip), only if push is off             | **New** |
| Forecast alert                  | rain: "expected" at ≥ 60%, "not expected" at ≤ 40%; daily high: 5 °C; snow or storm on/off; compared with what the owner last heard; days within the 7-day forecast | Alerts spec A3, A5 |
| AI-trip prompt                  | once per search; stops for the session after 2 "Not now"                                     | **New** |
| Plus price                      | €2.99/month, €24.99/year (set in Stripe, not in PLANS)                                       | Brief 3.9  |
| Trip title                      | 1–100 characters                                                                             | Existing   |
| Trip notes                      | up to 1,000 characters                                                                       | Existing   |
| Trip length                     | up to 30 days (start and end day both counted); start at most 2 years ahead                  | Existing   |
| Attractions per trip            | 50                                                                                           | Existing   |
| Comparison comfort range        | 18–24 °C: the average daily high closest to it is best (0 inside the range)                  | **New**    |
| Trips saved on a device         | 10, the least recently opened is dropped first (PWA, offline reading)                        | **New**    |
| Push subscriptions              | 5 devices per user; a new one replaces the oldest; deleted when no trip of the user has alerts on | **New**    |

Burst limits (too many requests in 15 minutes, login and registration attempts, resending verification) protect against abuse. They are the same for every plan, don't use up daily limits, and are set in the technical part (§12), not per plan. (Where §3.2 lives is decided in §10.1.)

### 3.3 Placement lifecycle

| Status (shown to the Partner) | How it gets there                                     | Takes a city place | Money                       |
| ----------------------------- | ----------------------------------------------------- | ------------------ | --------------------------- |
| Waiting for approval          | Payment confirmed by the webhook                      | Yes                | Paid                        |
| Live until [date]             | Admin approves; the 30 days start now                 | Yes                | Paid                        |
| Not approved                  | Admin rejects                                         | No (freed)         | Refunded                    |
| Not reviewed                  | 7 days without a decision                             | No (freed)         | Refunded                    |
| Ended                         | 30 days passed                                        | No (freed)         | Paid                        |
| Ended early                   | Admin ends it (C15), or the Partner deletes the account (C19) | No (freed) | **Not refunded**           |

### 3.4 How usage is counted

- **Search:** counted when the browser asks the server for attractions, even from the cache. The same place and dates count once a day. Opening a saved trip or reloading results never counts. A guest who registers starts a new count that day. **The AI assistant's attraction lookups never count as searches** (C9); they still use the OpenTripMap budget.
- **AI message:** each message sent counts against the **sender's** daily limit and the global Gemini budget. A message that fails because of the provider doesn't count (C7).
- **Email:** each email counts against the global email budget (§5). The alert email also counts against its 1-a-day-per-user limit.

---

## 4. External services and daily budgets

| Service                      | Called from                                    | Through quotaService | Used by                                                                  | Personal limit                               | Cache                        | Global daily budget                                  | When unavailable or budget used up                         |
| ---------------------------- | ---------------------------------------------- | -------------------- | ------------------------------------------------------------------------ | -------------------------------------------- | ---------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| Open-Meteo geocoding         | Server                                         | Yes                  | Search (UC-1), adding attractions (UC-4)                                 | none (decision 0004)                         | 7 days, "not found" included | 8,000 requests (C8)                                  | Cached places still work; new ones M37 or M37a             |
| Open-Meteo forecast          | Browser                                        | No (decision 0003)   | Search results, trip page, public link page, comparison, AI messages (browser attaches it) | Open-Meteo's own limit per user IP | none                         | none                                                 | M36; map, attractions and saving keep working              |
| Open-Meteo forecast (alerts) | GitHub Actions runner                          | No                   | Forecast alerts: one call per unique location a day                      | —                                            | —                            | none                                   | Skipped that day                                           |
| OpenTripMap                  | Server                                         | Yes                  | Search, adding attractions, AI attraction lookups                        | the daily search limit (not for AI lookups, C9) | 24 hours                  | 4,500 requests                                       | Cached places still load; new ones M35 or M35a             |
| OpenStreetMap tiles          | Browser                                        | No                   | Every map                                                                | —                                            | never cached (tile policy)   | none                                                 | M39 offline                                                |
| Google Gemini 3.5 Flash Lite | Server                                         | Yes                  | AI assistant                                                             | AI messages a day (§3)                       | none                         | 400 requests (80% of 500, C21), reset at midnight Pacific time (C11). Counts Gemini requests, not user messages | M34 when our budget is used up; M34a if Gemini fails or refuses |
| Brevo (HTTPS API)            | Server, through emailService                   | Yes (email budget)   | All emails (§5)                                                          | alert email 1 a day; resend is burst-limited | —                            | 290 emails                                           | By priority (§5); M41 for priority 1                       |
| Stripe                       | Browser (Checkout) + server (webhook, billing) | No                   | Plus, placements, refunds                                                | —                                            | —                            | none (test mode)                                     | M42                                                        |
| Web push                     | Server                                         | No                   | Forecast alerts                                                          | —                                            | —                            | none                                                 | Falls back to the alert email                              |
| Socket.IO                    | Inside the Wandr server                        | No                   | Group chat, forecast system messages                                     | message size and burst limit                 | —                            | none                                                 | "Reconnecting…", then reload missed messages               |

**No external service:** ratings, folders, reports (from daily counts in the database), placement statistics, the admin panel.

**The admin panel** shows today's usage against every global budget in this table, so the estimates can be replaced with measured values (NFR-F7).

**Gemini's day (C11):** Google resets its Gemini quota at midnight Pacific time, which is 9:00 Warsaw time for most of the year (8:00 for a few weeks in spring and autumn, when the two clock changes fall on different dates). Wandr's global Gemini budget resets at the same moment, so the two counters always cover the same day and Wandr can never go over Google's limit. Users' own AI limits (5 or 25 messages) still reset at midnight Warsaw time.

---

## 5. Email priorities

| Email                           | Trigger                                                     | Priority | If the budget for its priority is used up                                                                                   |
| ------------------------------- | ----------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Email verification (and resend) | Registration (user or Partner), "Resend verification email" | 1        | Not sent; M41                                                                                                               |
| Password reset                  | "Forgot password"                                           | 1        | Not sent; the response stays the same for every email address (NFR-S6), so M41 is shown to everyone while the budget is out |
| Trip-sharing notification       | Owner adds a collaborator (UC-2 step 9)                     | 2        | Dropped. The trip is already in their My Trips with the "New" badge (UC-2 E5)                                               |
| Partner placement reminder      | 3 days before a placement ends                              | 2        | Tried again the next day until the placement ends (C23) |
| Forecast alert                  | Daily alert run, push off, at most 1 a day per user         | 3        | Dropped. The chat system message still goes to shared trips                                                                 |

**Rule (C20):** lower priorities stop early, so priority 1 always has room. Of the 290 emails a day, forecast alerts stop once 150 have been sent, sharing notifications and Partner reminders once 220 have been sent, and verification and password reset can use all 290, so at least 70 are always kept for them. Nothing is queued to the next day except the Partner reminder.

**No other emails** are sent by Wandr: no welcome, no password-changed notice, no placement approved, rejected or refunded email (the Partner panel shows the status). Stripe's own receipts are Stripe's, not Brevo's.

---

## 6. Standard user-facing messages

Rules for every message: say what happened and what the user can do, never show a raw error, never echo user input (NFR-S5). Where a limit resets, say when: "at midnight (Warsaw time)". Every upgrade button says **"Upgrade to Wandr Plus"** and opens the plan picker, then Stripe Checkout.

**Source:** UC / Brief = existing copy, use as is. **New** = drafted here.

### 6.1 Search and trip limits

| ID  | When                                              | Message                                                                                                   | Source  |
| --- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------- |
| M1  | Daily search limit reached                        | You have reached today's search limit. It resets at midnight (Warsaw time).                               | UC-1 E5 |
| M2  | Unverified user at the limit (with M1)            | Confirm your email to search up to 60 times a day                                                         | UC-1 E5 |
| M3  | Too many searches in 15 minutes                   | You're searching too fast. Wait a few minutes and try again.                                              | UC-1 E9 |
| M4  | Free: 2 trips by hand reached, AI slot still free | Free accounts can save up to 2 trips created manually. You can still create 1 trip with the AI assistant. | UC-1 E2 |
| M5  | Free: 2 trips by hand reached, AI slot used       | Free accounts can save up to 2 trips created manually.                                                    | UC-1 E2 |
| M6  | Free: saving a second AI trip (e.g. another tab)  | Free accounts can save 1 trip created with the AI assistant.                                              | **New** |
| M7  | Plus: 100 trips                                   | You've reached 100 saved trips. Delete a trip to save a new one.                                          | **New** |
| M8  | Over the Free limit after a downgrade, saving new | You have more trips than the Free plan allows. Upgrade to Wandr Plus, or delete trips to save a new one.  | **New** |
| —   | Guest selects "Save trip" (with **Log in** / **Register**) | Log in to save your trip                                                                         | UC-1 1.1 |
| —   | Home and My Trips while a trip draft exists       | You have an unsaved trip to [destination]. — **Continue** / **Discard**                                   | **New** |
| —   | Draft saved automatically after login             | Saving your trip…                                                                                         | **New** |
| —   | Draft's start date has passed                     | The dates of this trip have passed. Search again with new dates.                                          | **New** |

### 6.2 Email verification

| ID  | When                                   | Message                                                                                      | Source  |
| --- | -------------------------------------- | -------------------------------------------------------------------------------------------- | ------- |
| M9  | Unverified user saves a trip or a copy | Confirm your email to save trips                                                             | UC-1 E1 |
| M10 | Unverified user rates an attraction    | Confirm your email to rate attractions                                                       | **New** |
| M11 | Unverified user tries to buy           | Confirm your email to upgrade to Wandr Plus / Confirm your email to buy a featured placement | **New** |

All three show a **"Resend verification email"** button.

### 6.3 Sharing and access

| ID   | When                                     | Message                                                                                                                | Source      |
| ---- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------- |
| M12  | Free owner selects Share                 | Trip sharing is a Wandr Plus feature                                                                                   | UC-2 E1     |
| M13  | No account with that email               | No Wandr account uses this email                                                                                       | UC-2 E2     |
| M14  | Already a member                         | This person already has access to the trip                                                                             | UC-2 E3     |
| M15  | 8 members                                | This trip has reached its member limit of 8 people                                                                     | UC-2 E4     |
| M16  | Invitee not verified                     | This person needs to confirm their email before they can be added                                                      | UC-2 E6     |
| M17  | Invitee is a Partner account             | Partner accounts can't be added to trips                                                                               | **New**     |
| M18  | Partner selects "Save a copy"            | Partner accounts can't save trips                                                                                      | **New**     |
| M19  | Leave confirmation                       | Leave this trip? You'll lose access to the trip and its chat.                                                          | UC-2 1.5    |
| M20  | Not a member (opened from a link or URL) | You don't have access to this trip                                                                                     | UC-2 E7     |
| M21  | Trip deleted, or access lost while editing | This trip is no longer available                                                                                     | UC-4 E2     |
| M22  | Removed while in the chat                | You no longer have access to this trip                                                                                 | UC-3 E1     |
| M23  | Viewer opens a trip                      | You can view this trip but not edit it                                                                                 | UC-4 E1     |
| M23a | Someone else saved first                 | Someone else changed this trip while you were editing. Reload to see the latest version, then make your changes again. | UC-4 E3     |

### 6.4 Plus ended, frozen trips, payments and account deletion

| ID   | When                                              | Message                                                                                                                                              | Source              |
| ---- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| M24  | Owner opens the sharing panel                     | Your Wandr Plus has ended. People already in this trip keep their access, but the chat is read-only and you can't change sharing until you upgrade.   | UC-2 E8             |
| M25  | Chat of a frozen trip                             | This chat is read-only because the trip owner's Wandr Plus has ended.                                                                                | UC-3 E4             |
| M26  | Editor of a frozen trip                           | This trip is read-only because the owner's Wandr Plus has ended.                                                                                     | UC-4 E4             |
| M27  | Owner, trip over the Free limit                   | This trip is read-only because it's over the Free limit. Upgrade to Wandr Plus, or delete older trips to edit it.                                     | UC-4 E4             |
| M27a | My Trips banner after a downgrade                 | Your Wandr Plus has ended. Nothing was deleted. Trips over the Free limit are read-only until you upgrade or delete trips.                           | **New**             |
| M28  | Billing page, cancelled                           | Plus until [date]                                                                                                                                    | **New** |
| M29  | Renewal failed, Stripe retrying                   | Your last payment failed. Update your card to keep Wandr Plus.                                                                                       | **New** |
| M30  | My Trips, folders hidden                          | Your folders are hidden while you're on the Free plan. They come back when you upgrade.                                                              | **New**             |
| M31  | Back from Checkout, webhook not in yet            | Finishing your upgrade…                                                                                                                              | UC-1 E2             |
| M31a | Delete account, Plus active or owned shared trips | Deleting your account cancels Wandr Plus at once, with no refund. Trips you own are deleted, including [n] shared trips; their members will lose them. | **New**             |
| M31b | Partner deletes account with placements           | Deleting your account ends your featured placements at once, with no refund, including any waiting for approval.                                     | C19, **New**        |
| M51  | Back from Checkout, Plus confirmed — **Continue** | You're on Wandr Plus. Your new limits work right away. | **New** |
| M52  | Back from Checkout, no confirmation after 30 s — **Check again** / **Go to my trips** | We haven't received confirmation of your payment yet. This usually takes a few minutes. | **New** |
| M53  | Back from a cancelled Checkout (toast)            | Checkout cancelled. You haven't been charged. | **New** |
| M54  | Billing page, cancelled (under M28)               | Your plan won't renew. You can resume it before [date] in Manage billing. | **New** |
| M55  | Plan picker, a Checkout is already open           | You already started a payment. We'll take you back to it. | **New** |

### 6.5 AI assistant

| ID   | When                                             | Message                                                                                           | Source              |
| ---- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ------------------- |
| M32  | Free, trip not created with AI (or read-only)    | On the Free plan, the AI assistant works only in your trip created with AI.                       | **New**             |
| M32a | Free, 5 messages used                            | You've used your 5 AI messages for today. They reset at midnight (Warsaw time).                   | **New**             |
| M32b | Plus, 25 messages used                           | You've used your 25 AI messages for today. They reset at midnight (Warsaw time).                  | **New**             |
| M33  | Shared trip, sender is a viewer or a Free editor | Only editors with Wandr Plus can message the assistant in this trip.                              | **New**             |
| M34  | Wandr's Gemini budget used up ([time] = when Google's day starts, usually 9:00) | The AI assistant is unavailable until [time] (Warsaw time). The rest of your trip works as usual. | **New** (brief 3.6), C11 |
| M34a | Gemini doesn't answer or refuses                 | The AI assistant isn't responding right now. Try again later.                                     | **New**             |
| —    | Panel notice (always)                            | Don't share personal details. Messages are processed by Google Gemini.                            | NFR-G9              |
| —    | AI-trip popup, Free with empty slot              | Want AI to plan this trip? This creates your 1 free AI trip. — **Plan with AI** / **Not now**     | **New**             |
| —    | AI message over 2,000 characters                 | Messages to the assistant can be up to 2,000 characters                                           | **New**             |
| —    | AI-trip prompt, Plus                             | Plan this trip with AI                                                                            | **New** |

### 6.6 Unavailable services and budgets

When a **budget** is the cause, the message says when the service is back; when the **provider** is down, it doesn't (C18, NFR-F3).

| ID   | When                                               | Message                                                                                  | Source     |
| ---- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------- |
| M35  | OpenTripMap doesn't answer                         | Attractions are unavailable right now                                                    | UC-1 E6    |
| M35a | OpenTripMap budget used up (uncached place)        | Attractions are unavailable right now. They'll be back after midnight (Warsaw time).     | C18        |
| M36  | Forecast fails in the browser                      | Weather temporarily unavailable.                                                         | UC-1 E6    |
| M37  | Geocoding doesn't answer                           | We can't search places right now. Try again in a moment.                                 | UC-1 E7    |
| M37a | Geocoding budget used up (uncached place)          | We can't search new places right now. Try again after midnight (Warsaw time).            | C18, **New** |
| M38  | Place not found                                    | We couldn't find "[destination]". Check the spelling and try again.                      | UC-1 E8    |
| M39  | Offline, map area                                  | Map needs a connection                                                                   | NFR-D4     |
| M40  | Travel dates more than 7 days ahead (comparison)   | No forecast yet                                                                          | Brief 3.11 |
| M40a | Trip dates have passed (forecast area)             | The dates of this trip have passed.                                                      | **New** |
| M41  | Priority-1 email budget used up                    | We can't send emails right now. Try again after midnight (Warsaw time).                  | **New**    |
| M42  | Stripe Checkout can't open                         | Payments are unavailable right now. Try again in a moment.                               | **New**    |
| M43  | Any unexpected server error                        | Something went wrong. Try again in a moment.                                             | **New**    |

### 6.7 Chat

| When                          | Message                                                                | Source   |
| ----------------------------- | ---------------------------------------------------------------------- | -------- |
| Message over 1,000 characters | Messages can be up to 1,000 characters                                 | UC-3 E3  |
| Message not stored            | Not sent (with **Retry**)                                              | UC-3 E2  |
| Connection lost               | Reconnecting…                                                          | UC-3 1.1 |
| Forecast change (system)      | Forecast update: rain is now expected on Sat, Dec 14.                   | **New** |
| Former members                | [Name] (removed from the trip) / [Name] (left the trip) / Deleted user | **New** |
| First chat, user has no name  | Add your name so others in this trip know who's writing. — [Name] field, **Save** / **Cancel** | **New** |
| Owner has no name (sharing panel, share email) | A Wandr user                                          | **New**  |

### 6.8 Partner and placements

| When                               | Message                                                                                                                       | Source    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------- |
| City has 3 places taken, a live placement ends first | This city has no free featured places right now. The next one frees up on [date].                           | **New** |
| City has 3 places taken, all waiting for approval    | This city has no free featured places right now. Check back in a few days.                                  | C24       |
| Placement statuses in the panel    | Waiting for approval · Live until [date] · Not approved, €20 refunded · Not reviewed in time, €20 refunded · Ended · Ended early | **New** |
| Label on every featured attraction | Sponsored                                                                                                                     | Brief 3.8 |

### 6.9 Account

| When                                                  | Message                                                                                                                                                         | Source                    |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Existing user without the 18+ confirmation, at login  | **Before you continue** — We've updated our terms. Please confirm to keep using Wandr. ☐ I am at least 18 years old and I have read the Privacy Policy. — **Continue** (active once ticked) / **Log out** | Checkbox NFR-G4; rest **New** |

### 6.10 Existing app messages

Already in the MVP and kept word for word.

| When                                         | Message                                                   | Source       |
| -------------------------------------------- | --------------------------------------------------------- | ------------ |
| Login: wrong email or password               | Invalid email or password.                                | **Existing** |
| Login: too many failed attempts              | Too many attempts. Wait 15 minutes and try again.         | **Existing** |
| Register: email already used                 | That email is already registered. **Log in instead.** (link) | **Existing** |
| Register: too many sign-ups from one address | Too many accounts created. Try again in an hour.          | **Existing** |
| Any other burst limit                        | Too many requests. Try again in 15 minutes.               | **Existing** |
| No response from the server                  | Connection failed. Check your internet and try again.     | **Existing** |
| My Trips can't load                          | Couldn't load your trips. — **Try again**                 | **Existing** |

### 6.11 Accounts

From the email verification, password reset and account settings specs (section 5 of each). [email] is the account's own stored address.

**Email verification**

| When                                                    | Message                                                                                                    | Source  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------- |
| Register page: link in the checkbox, footer link        | Privacy Policy                                                                                             | NFR-G1  |
| Banner, logged-in unverified user, email sent           | Confirm your email to save trips and rate attractions. We sent a link to [email].                          | **New** |
| Banner, email not sent at registration (Brevo)          | Confirm your email to save trips and rate attractions. We couldn't send the link to [email] yet.           | **New** |
| Banner, email not sent at registration (budget)         | M41                                                                                                        | §6.6    |
| After resending                                         | We sent a new link to [email]. It's valid for 24 hours.                                                    | **New** |
| Resend limit reached                                    | You've asked for several links in the last hour. Try again later.                                          | **New** |
| Resend, already verified                                | Your email is already confirmed.                                                                           | **New** |
| Resend, Brevo down or not configured                    | We couldn't send the email right now. Try again in a moment.                                               | **New** |
| `/verify-email` title and button                        | Confirm your email — **Confirm email**                                                                     | **New** |
| Confirmed                                               | Your email is confirmed. — **Go to my trips**                                                              | **New** |
| Link expired or used, logged out                        | This link has expired or was already used. Log in and request a new one.                                   | **New** |
| Link expired or used, logged in                         | This link has expired or was already used. — **Resend verification email** (unverified) or **Go to my trips** (verified) | **New** |
| No token in the link                                    | This link is incomplete. Open the link from your email again.                                              | **New** |
| Too many attempts (verify or reset link)                | Too many attempts. Wait a few minutes and try again.                                                       | **New** |

**Password reset** ([email] on the forgot page is what the user typed, shown back to them in the browser)

| When                                                    | Message                                                                                                    | Source  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------- |
| Login page, under the password field                    | Forgot password?                                                                                           | **New** |
| `/forgot-password` title and button                     | Reset your password — **Send reset link**                                                                  | **New** |
| After sending (the same for every address)              | If an account exists for [email], we've sent a link to reset your password. It's valid for 30 minutes. — **Back to login** | **New** |
| Forgot password, email budget used up                   | M41                                                                                                        | §6.6    |
| Forgot password, IP limit                               | Too many reset requests. Try again in an hour.                                                             | **New** |
| `/reset-password` title and button                      | Set a new password — **Set new password**                                                                  | **New** |
| The two new passwords differ                            | The passwords don't match.                                                                                 | **New** |
| After the reset, on the login page                      | Your password has been changed. Log in with your new password.                                             | **New** |
| Reset link expired or used                              | This link has expired or was already used. — **Request a new link**                                        | **New** |
| Reset link without a token; too many attempts           | The verify page's texts above                                                                              | **New** |
| Change password (account page), success                 | Your password has been changed. You've been logged out on your other devices.                              | **New** |
| Change password or delete account, wrong password       | Your current password is wrong.                                                                            | **New** |
| Change password or delete account, too many wrong       | Too many wrong passwords. Wait 15 minutes and try again.                                                   | **New** |

**Account settings**

| When                                                    | Message                                                                                                    | Source  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------- |
| `/account` title; the navbar link without a display name | Account                                                                                                   | **New** |
| Email status                                            | Email confirmed / Not confirmed yet — **Resend verification email**                                        | **New** |
| Display name hint                                       | Shown to people in your shared trips. Up to 60 characters.                                                 | **New** |
| Display name saved                                      | Saved.                                                                                                     | **New** |
| "Delete account" section                                | Permanently delete your account and everything in it. — **Delete account**                                 | **New** |
| Delete confirmation title                               | Delete your account?                                                                                       | **New** |
| Delete confirmation, user account                       | Your trips and everything in them will be deleted. This can't be undone.                                   | **New** |
| Delete confirmation, Partner account                    | Your account will be deleted. This can't be undone.                                                        | **New** |
| Delete confirmation buttons                             | **Delete my account** / **Cancel**; while deleting: Deleting…                                              | **New** |
| Deleted (home page)                                     | Your account has been deleted.                                                                             | **New** |
| Deletion incomplete (home page)                         | Your account has been closed, but we couldn't remove all of its data yet. It will be removed soon.        | **New** |
| Terms modal                                             | §6.9                                                                                                       | §6.9    |

### 6.12 Trip editing

Agreed 2026-12-14 (trip editing spec §5). Titles and buttons are in **bold** in the "When" column.

| ID   | When                                                                                              | Message                                                                                                  | Source  |
| ---- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------- |
| M44  | Title empty                                                                                             | Add a title for this trip                                                                                | **New** |
| M44a | Title too long                                                                                          | Titles can be up to [n] characters                                                                       | **New** |
| M44b | Notes too long                                                                                          | Notes can be up to [n] characters                                                                        | **New** |
| M45  | End date before start date                                                                              | The end date can't be before the start date                                                              | **New** |
| M45a | Trip too long                                                                                           | A trip can be up to [n] days long                                                                        | **New** |
| M45b | Start date moved into the past                                                                          | The start date can't be in the past                                                                      | **New** |
| M45c | Start date too far ahead                                                                                | The start date can be up to [years] years ahead                                                          | **New** |
| M46  | Attraction limit reached                                                                                | A trip can have up to [n] attractions. Remove one to add another.                                        | **New** |
| M47  | Another member saved while the user is editing (live, E2) — **Reload**                                 | Someone else just saved changes to this trip. Reload to see them before you save.                        | **New** |
| M48  | Cancel or Reload with unsaved changes: **Discard your changes?** — **Discard** / **Keep editing**       | Your changes to this trip won't be saved.                                                                | **New** |
| M48a | Leaving the page with unsaved changes: **Leave without saving?** — **Leave** / **Keep editing**         | Your changes to this trip won't be saved.                                                                | **New** |
| M49  | Deleting a trip failed                                                                            | Couldn't delete this trip. Try again in a moment.                                                        | **New** |
| M50  | Delete, trip not shared: **Delete this trip?** — **Delete trip** / **Cancel**                     | This can't be undone.                                                                                    | **New** |
| M50a | Delete, trip shared ([n] = collaborators): **Delete this trip?** — **Delete trip** / **Cancel**   | It will also be removed for the [n] people you shared it with, together with its chat. This can't be undone. | **New** |
| M49a | Save while offline                                                                                      | You're offline. Keep this page open and save when you're back online.                                    | **New** |
| —    | Trip page buttons (edit mode: **Save changes** shows Saving… while saving)                              | **Edit** · **Save changes** · **Cancel** · **Reload**                                                    | **New** |
| —    | Toast after saving                                                                                      | Changes saved                                                                                            | **New** |
| —    | Destination in edit mode                                                                                | The destination can't be changed after saving.                                                           | **New** |
| —    | Attraction row buttons (icon buttons, accessible names)                                                 | **Move up** · **Move down** · **Remove**                                                                 | **New** |
| —    | Below the attraction list; in the panel: **Add** / **Added**                                            | Add attractions                                                                                          | **New** |
| —    | Add attractions panel title                                                                             | Add attractions near [destination]                                                                       | **New** |
| —    | Add attractions panel hint ([used] from the latest search, [limit] from `/me`)                          | Each new search uses 1 of today's searches ([used]/[limit]).                                             | **New** |
| —    | Toast after deleting                                                                              | Trip deleted                                                                                             | **New** |
| —    | Trip with no attractions                                                                          | No attractions yet.                                                                                      | **New** |


### 6.13 Wandr Plus

Agreed 2026-12-15 (Wandr Plus spec §5). [n] comes from PLANS through the server, [price] from Stripe, [date] is the Warsaw day. Titles and buttons are in **bold** in the "When" column.

| ID  | When                                                                 | Message                                                                                         | Source  |
| --- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| —   | Plan picker title (dialog; bottom sheet on mobile)                   | **Upgrade to Wandr Plus**                                                                       | **New** |
| —   | Plan picker options ([n] from the two prices, rounded down)          | **Monthly** · **Yearly** · Save [n]% · [price] / month · [price] / year · incl. VAT              | **New** |
| —   | Plan picker options, accessible group name                           | Billing period                                                                                  | **New** |
| —   | Plan picker benefits                                                 | [n] searches a day · Up to [n] saved trips · Share trips with up to [n] people and chat together · [n] AI messages a day, in all your AI trips · Folders, destination comparison and forecast alerts | **New** |
| —   | Plan picker and plans page small print                               | Cancel anytime. You keep Plus until the end of the period you've paid for.                      | **New** |
| —   | Plan picker, Stripe test key                                         | Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any CVC. | **New** |
| —   | Plan picker buttons (**Continue to payment** shows Opening checkout… while waiting) | **Continue to payment** · **Cancel**                                             | **New** |
| —   | Upgrade and billing buttons while offline                            | You're offline.                                                                                 | **New** |
| —   | Success page buttons: M51 — **Continue**; M52 — **Check again** / **Go to my trips** | **Continue** · **Check again**                                                  | **New** |
| —   | Plans page (`/plus`) title and subtitle; navbar link                 | **Wandr Plus** · Plan more trips, share them with friends and let AI help.                      | **New** |
| —   | Plans page prices                                                    | [price] / month or [price] / year (save [n]%)                                                   | **New** |
| —   | Plans page, guest                                                    | **Log in** · **Register**                                                                       | **New** |
| —   | Plans page and billing page, Plus — **Manage billing**               | You're on Wandr Plus.                                                                           | **New** |
| —   | Plans page and billing page, Partner                                 | Partner accounts can't buy Wandr Plus. To plan trips, register a separate user account.         | **New** |
| —   | Comparison table (Free and Plus columns), row names                  | Searches a day · Saved trips · Sharing and group chat · AI assistant · Folders · Destination comparison · Forecast alerts | **New** |
| —   | Comparison table cells                                               | Up to [n] people · [n] messages a day, in your AI trip · [n] messages a day, in all your AI trips · Included · Not included | **New** |
| —   | Billing page title; account page link                                | **Billing**                                                                                     | **New** |
| —   | Billing page, Free                                                   | You're on the Free plan.                                                                        | **New** |
| —   | Billing page, renewing                                               | Wandr Plus · Monthly · Wandr Plus · Yearly · Renews on [date]                                   | **New** |
| —   | Billing page, **Manage billing** hint                                | Change your card, see invoices or cancel.                                                       | **New** |
| —   | Billing page and M29 banner button                                   | **Update card**                                                                                 | **New** |
| —   | Billing page, back from the Customer Portal                          | Updating…                                                                                       | **New** |
| —   | Account page, plan section                                           | **Plan** · Free · Wandr Plus                                                                    | **New** |

### 6.14 Trip sharing

Agreed 2026-12-15 (trip sharing spec §5). [email] is the account's own stored address; [owner name] falls back to "A Wandr user" (§6.7). Titles and buttons are in **bold** in the "When" column.

| ID   | When                                                                                          | Message                                                                                         | Source  |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| M56  | Person added, email sent (toast)                                                              | Added. They'll find the trip in their My Trips.                                                 | **New** |
| M56a | Person added, email not sent (toast)                                                          | Added. We couldn't email them, but the trip is in their My Trips.                               | **New** |
| M57  | Invalid email in the invite form                                                              | Enter a valid email address                                                                     | **New** |
| M58  | Remove confirmation: **Remove this person?** — **Remove** / **Cancel**                        | They'll lose access to the trip and its chat.                                                   | **New** |
| M59  | Revoke confirmation: **Revoke this link?** — **Revoke link** / **Cancel**                     | Anyone with it will lose access. A new link will have a different address.                      | **New** |
| M60  | Public link revoked, unknown or deleted (one page for every reason)                           | This link doesn't work anymore. Ask the person who shared it for a new one.                     | **New** |
| M61  | A member presses "Save a copy" on the link page — **Go to my trips**                          | You're already in this trip, so you don't need a copy.                                          | **New** |
| —    | Under M20, logged in — **Go to my trips**                                                     | You're logged in as [email].                                                                    | **New** |
| —    | Sharing panel title; count; owner row; close button                                           | **Share trip** · [n] of 8 people · [Owner name] (you) · Owner · **Close**                       | **New** |
| —    | Sharing panel, no collaborators                                                               | Add people to plan this trip together.                                                          | **New** |
| —    | Invite form (label, placeholder, roles, button with Adding… while waiting)                    | Email · name@example.com · **Editor** · **Viewer** · **Add**                                    | **New** |
| —    | Invite form, role hint                                                                        | Editors can change the trip. Viewers can only look and chat.                                    | **New** |
| —    | Public link hint                                                                              | Anyone with the link can see the title, dates, attractions and forecast. They can't see notes, people or the chat. | **New** |
| —    | Public link buttons                                                                           | **Create link** · **Copy link** · **Revoke link**                                               | **New** |
| —    | Clipboard failed                                                                              | Couldn't copy. Select the link and copy it.                                                     | **New** |
| —    | Toasts                                                                                        | Role updated · Link copied · You left the trip. · Copy saved to My Trips — **Open**              | **New** |
| —    | Trip page and My Trips card, shared trip                                                      | Shared by [owner name] · Editor · Viewer · **Leave trip**                                       | **New** |
| —    | Link page label; guest prompt (**Log in** / **Register**); guest footer (**Register**)        | Shared trip · Log in to save a copy · Plan your own trips with Wandr.                           | **New** |
| —    | Sharing email subject                                                                         | [Owner name] shared "[Trip title]" with you                                                     | UC-2 step 9 |
| —    | Sharing email body — **Open trip**                                                            | [Owner name] added you to "[Trip title]" on Wandr as an editor. (or "as a viewer.") · [start date] – [end date] · You can leave this trip at any time from the trip page. | **New** |

### 6.15 Group chat

Agreed 2026-12-15 (group chat spec §5). Dates in the chat are en-US, in the device's time zone. Titles and buttons are in **bold** in the "When" column.

| ID   | When                                                                                          | Message                                                                                         | Source  |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| M62  | Too many chat messages in a short time (`CHAT_RATE_LIMITED`)                                  | You're sending messages too fast. Wait a moment and try again.                                  | **New** |
| M63  | Chat history can't load — **Try again**                                                       | Couldn't load messages.                                                                         | **New** |
| M64  | Connection stopped because the chat is open in more than 5 places — **Reload**                | This chat is open in too many places. Reload to use it here.                                    | **New** |
| —    | Empty chat                                                                                    | No messages yet. Start the conversation.                                                        | **New** |
| —    | No collaborators, Plus owner — **Share** (Free owner: M12 — **Upgrade to Wandr Plus**)        | Share this trip to chat with the people you plan it with.                                       | **New** |
| —    | Input placeholder and button                                                                  | Write a message… · **Send**                                                                     | **New** |
| —    | Character counter (from `chatCounterFromChars`)                                               | [n] / 1,000                                                                                     | **New** |
| —    | Own message being sent                                                                        | Sending…                                                                                        | **New** |
| —    | Unread divider; jump button when scrolled up                                                  | New messages · [n] new messages                                                                 | **New** |
| —    | Top of the history                                                                            | Start of the chat                                                                               | **New** |
| —    | Day separators                                                                                | Today · Yesterday · Mon, Dec 14                                                                 | **New** |
| —    | No name, prompt cancelled                                                                     | **Add your name to write**                                                                      | **New** |
| —    | Trip page tabs; Chat tab with unread; My Trips card badge                                     | **Plan** · **Chat** · Chat · [n] · [n] new · 99+                                                | **New** |
| —    | Sender who is no longer a member or a listed former member, or has no name                    | A Wandr user                                                                                    | **New** |

### 6.16 AI assistant

Agreed 2026-12-16 (AI assistant spec §5). [destination] and [n] come from the trip, [limit] from PLANS through the server. Titles and buttons are in **bold** in the "When" column.

| ID   | When                                                                                          | Message                                                                                         | Source  |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| M65  | Too many AI messages in a short time (`AI_RATE_LIMITED`, `ai` burst limiter, 10 / 5 min)      | You're sending messages too fast. Wait a few minutes and try again.                             | **New** |
| M66  | AI conversation can't load — **Try again**                                                    | Couldn't load the conversation.                                                                 | **New** |
| —    | Trip page tab (shown when the user can send or the trip has a conversation)                   | **Assistant**                                                                                   | **New** |
| —    | Welcome in an empty conversation, user can send                                               | Hi! I can suggest places in [destination] that fit your dates and the forecast. What would you like to plan? | **New** |
| —    | Starter buttons (fill the input, don't send; [n] = trip length, at most 7)                    | Plan [n] days here · What can we do if it rains? · Show the best-rated places                   | **New** |
| —    | Input placeholder and button                                                                  | Ask about this trip… · **Send**                                                                 | **New** |
| —    | Character counter (from 1,800)                                                                | [n] / 2,000                                                                                     | **New** |
| —    | Allowance under the input                                                                     | [n] of [limit] messages left today                                                              | **New** |
| —    | Waiting for the answer; after 20 s                                                            | Thinking… · Still working on it…                                                                | **New** |
| —    | Labels                                                                                        | Wandr assistant · [Name] asked                                                                  | **New** |
| —    | Suggestion card rating (nothing when unrated)                                                 | ★ [avg] · [n] ratings                                                                           | **New** |
| —    | Suggestion card buttons                                                                       | **Add to trip** · **Added** · **Add all ([n])**                                                 | **New** |
| —    | Toasts after adding                                                                           | Added to your trip · [n] places added to your trip                                              | **New** |
| M67  | Regular trip that already has a conversation (`AI_TRIP_REQUIRED`)                             | The AI assistant works only in AI trips.                                                        | **New** |
| —    | Trip header button (owner, regular trip, `ai.canTurnOn`)                                      | **Plan with AI**                                                                                | **New** |
| —    | Confirm, Plus — **Turn on** / **Cancel**                                                      | Turn this trip into an AI trip? The assistant will work here for everyone who can edit it. This can't be undone. | **New** |
| —    | Confirm, Free — **Turn on** / **Cancel**                                                      | Turn this trip into your 1 free AI trip? The assistant will work here. This can't be undone.    | **New** |

### 6.17 Attraction ratings

Agreed 2026-12-16 (ratings spec §5). [avg] is rounded to one decimal; [n] for the review length comes from PLANS through the server. Reused: M10, M43, "A Wandr user", **Resend verification email**, **Close**, **Try again**.

| ID   | When                                                                                         | Message                                                                                        | Source  |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| M68  | Save without stars (`RATING_STARS_INVALID`)                                                   | Choose from 1 to 5 stars                                                                        | **New** |
| M68a | Review too long (`REVIEW_TOO_LONG`)                                                           | Reviews can be up to [n] characters                                                             | **New** |
| M69  | Delete confirmation: **Delete your rating?** — **Delete** / **Cancel**                        | Your stars and review will be removed.                                                          | **New** |
| M70  | Reviews can't load — **Try again**                                                            | Couldn't load reviews.                                                                          | **New** |
| M71  | Save or delete while offline (once PWA exists)                                                | You're offline. Try again when you're back online.                                              | **New** |
| M72  | Guest selects Rate — **Log in** / **Register**                                                | Log in to rate this place                                                                       | **New** |
| —    | Rating line (one decimal)                                                                     | ★ [avg] · [n] ratings · ★ [avg] · 1 rating · No ratings yet                                     | **New** |
| —    | Rating line, accessible name                                                                  | Rated [avg] out of 5 from [n] ratings. Show reviews · Rated [avg] out of 5 from 1 rating. Show reviews · No ratings yet. Show reviews | **New** |
| —    | Rate button (hidden for Partners)                                                             | **Rate** · **Your rating: ★ [n]**                                                               | **New** |
| —    | Search list sort control                                                                      | Sort by · **Default** · **Rating**                                                              | **New** |
| —    | Reviews panel: own rating, entry, more, empty                                                 | Your rating · (edited) · **Show more** · No reviews yet. Be the first to rate this place.       | **New** |
| —    | Rating form title and stars (group "Your rating")                                             | Rate [attraction name] · 1 star · [n] stars                                                     | **New** |
| —    | Review field and counter (from 450)                                                           | Review (optional) · What should other travellers know? · [n] / 500                              | **New** |
| —    | Form buttons                                                                                  | **Save** · **Saving…** · **Delete rating**                                                      | **New** |
| —    | Toasts                                                                                        | Rating saved · Rating deleted                                                                   | **New** |

### 6.18 Trip folders

Agreed 2026-12-16 (folders spec §5). [n] for the name length comes from PLANS through the server. No message repeats the typed name. Reused: M21, M30, M27a, M43, "Upgrade to Wandr Plus", "You're offline.", "Connection failed. Check your internet and try again.", "Too many requests. Try again in 15 minutes."

| ID   | When                                                                                         | Message                                                                                        | Source  |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------- |
| M73  | Folder name empty                                                                             | Add a name for this folder                                                                      | **New** |
| M73a | Folder name too long                                                                          | Folder names can be up to [n] characters                                                        | **New** |
| M73b | Exact name already used (`FOLDER_NAME_TAKEN`)                                                 | You already have a folder with this name                                                        | **New** |
| M73c | Name is "Unsorted" in any case (`FOLDER_NAME_RESERVED`)                                       | This name is used for trips outside folders. Choose another name.                               | **New** |
| M74  | Free user selects New folder — **Upgrade to Wandr Plus** / **Cancel**                         | Folders are a Wandr Plus feature                                                                | **New** |
| M75  | Folder deleted meanwhile (`FOLDER_NOT_FOUND`)                                                 | This folder no longer exists.                                                                   | **New** |
| M76  | Delete a folder with trips: **Delete this folder?** — **Delete folder** / **Cancel** (1 trip: "Its 1 trip will move…") | Its [n] trips will move to Unsorted. No trips are deleted.                    | **New** |
| —    | Buttons and labels                                                                            | **New folder** · Plus · **Move to folder** · **Rename** · **Delete folder**                     | **New** |
| —    | Sections                                                                                      | Unsorted · [n] trips · 1 trip · No trips in this folder yet.                                    | **New** |
| —    | New folder dialog                                                                             | New folder · Name · e.g. Summer 2027 · **Create** · **Creating…** · **Cancel**                  | **New** |
| —    | Rename dialog                                                                                 | Rename folder · **Save** · **Saving…** · **Cancel**                                             | **New** |
| —    | Move dialog                                                                                   | Move to folder · Unsorted · **New folder…** · **Move** · **Moving…** · **Cancel**               | **New** |
| —    | Toasts                                                                                        | Folder created · Folder renamed · Folder deleted · Trip moved                                   | **New** |
| —    | Delete folder confirm title                                                                   | Delete this folder?                                                                             | **New** |
| —    | "⋯" menu buttons, accessible names                                                            | Trip actions · Folder actions                                                                   | **New** |

### 6.19 Destination comparison

Agreed 2026-12-17 (comparison spec §5). [min] and [max] (2 and 3) come from PLANS through the server, the comfort range from `LIMITS`. Reused: M11, M21, M36, M40, M40a, M43, "Upgrade to Wandr Plus", "Connection failed. Check your internet and try again.", "Too many requests. Try again in 15 minutes."

| ID   | When                                                                                                | Message                                                                       | Source  |
| ---- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------- |
| M77  | Not on Plus (Compare button, `/compare`, `PLUS_REQUIRED`) — **Upgrade to Wandr Plus** / **Cancel** (page: **Go to my trips**) | Destination comparison is a Wandr Plus feature                  | **New** |
| M78  | Address invalid (wrong number of trips, duplicates) — **Choose trips**                               | Pick [min] or [max] trips to compare.                                         | **New** |
| M79  | Fewer than [min] of the trips still available — **Choose trips**                                     | Some of these trips are no longer available. Pick [min] or [max] trips to compare. | **New** |
| M80  | Comparison can't load — **Try again**                                                                | Couldn't load the comparison.                                                 | **New** |
| —    | Buttons and labels                                                                                   | **Compare** · Plus · **Compare trips** · **Cancel** · **Change trips** · **Open trip** · **Remove** · **Choose trips** · Best | **New** |
| —    | Picker texts                                                                                         | Select [min] or [max] trips · [n] of [max] selected · You can compare up to [max] trips · Save at least [min] trips to compare them | **New** |
| —    | Page texts                                                                                           | Compare trips · The best value in each row is highlighted. Weather is the forecast for the trip dates. · Best: closest to [min]–[max] °C · Forecast for [n] of [m] days | **New** |
| —    | Row names                                                                                            | Temperature · Chance of rain · Wind · Saved attractions · Average rating      | **New** |
| —    | Cell texts                                                                                           | [high]° / [low]° · Up to [n]% · Up to [n] km/h · [n] places · 1 place · No places yet · ★ [avg] · [r] ratings · [k] of [n] places rated · No ratings yet | **New** |
| —    | Accessible names                                                                                     | Remove from comparison · High [high] °C, low [low] °C · Rated [avg] out of 5 from [r] ratings | **New** |

### 6.20 Installable app (PWA)

Agreed 2026-12-17 (PWA spec §5). [date, time] is in the device's time zone, en-US ("Dec 16, 6:40 PM"). Reused: M20, M21, M22, M23a, M36, M39, M48a, M49a, M71, "You're offline.", "Connection failed. Check your internet and try again.", "Reconnecting…".

| ID   | When                                              | Message                                                                                   | Source  |
| ---- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| M81  | Offline banner, every page                        | You're offline. You can still open trips you've viewed on this device.                    | **New** |
| M82  | Trip without an offline copy — **Go to my trips** | This trip isn't saved on this device. Open it once while you're online to read it offline. | **New** |
| M82a | My Trips offline, dimmed card hint                | Not saved on this device                                                                  | **New** |
| M83  | New version — **Reload**                          | A new version of Wandr is available.                                                      | **New** |
| —    | Buttons and labels                                | **Install app** · **Install Wandr** · Saved on this device [date, time] · **Reload** · **Go to my trips** · **Close** | **New** |
| —    | iOS install steps                                 | 1. Tap the Share button in Safari. 2. Choose Add to Home Screen. 3. Tap Add.              | **New** |
| —    | Manifest                                          | Name "Wandr", short name "Wandr"                                                          | **New** |

### 6.21 Forecast alerts

Agreed 2026-12-17 (forecast alerts spec §5, PWA spec §5.3). Reused: M21, M43, "Forecast update: …" (§6.7), "Upgrade to Wandr Plus", "You're offline.", **Cancel**, **How to install**.

| ID  | When                                                                                         | Message                                                                                                                                      | Source  |
| --- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| M84 | Alerts switch, notifications declined, blocked or unavailable                                | Notifications are off on this device, so we'll email you (at most once a day). To get notifications, allow them for Wandr in your browser settings. | **New** |
| M85 | Alerts switch, iOS Safari not installed — **How to install**                                 | To get notifications on iPhone or iPad, install Wandr first. Until then, we'll email you (at most once a day).                                 | **New** |
| M86 | Free owner selects the locked switch, or `PLUS_REQUIRED` — **Upgrade to Wandr Plus** / **Cancel** | Forecast alerts are a Wandr Plus feature                                                                                                 | **New** |
| M87 | Free owner, alerts were on before the downgrade                                              | Alerts are paused while you're on the Free plan. They start again when you upgrade.                                                          | **New** |
| M88 | Alerts on, push works on this device                                                         | On. We'll send a notification to this device when the forecast changes a lot.                                                               | **New** |
| M89 | Alerts on, the trip starts more than 6 days after today                                      | We'll start checking 7 days before your trip.                                                                                                | **New** |
| M90 | Trip ended (replaces the switch)                                                             | This trip has ended, so alerts have stopped.                                                                                                 | **New** |
| —   | Switch label, badge, accessible name                                                         | **Forecast alerts** · Plus · Forecast alerts for this trip                                                                                   | **New** |
| —   | Hint, Plus owner, alerts off                                                                 | We'll tell you when the forecast for this trip changes a lot.                                                                                | **New** |
| —   | Toasts                                                                                       | Forecast alerts on · Forecast alerts off                                                                                                     | **New** |
| —   | Push explainer — **Allow notifications** / **Not now**                                       | Get forecast alerts on this device? · We'll send a notification when the forecast for this trip changes a lot. You can turn it off anytime.  | **New** |
| —   | Alert text parts (after "Forecast update: ", [day] as in §6.7)                               | rain is now expected on [day] · rain is no longer expected on [day] · snow is now expected on [day] · snow is no longer expected on [day] · storms are now expected on [day] · storms are no longer expected on [day] · it will be [n]° warmer on [day] (high [t] °C) · it will be [n]° colder on [day] (high [t] °C) | **New** |
| —   | Alert text joins                                                                             | 1 part: "Forecast update: [part]." · 2: "Forecast update: [part], and [part]." · 3 or more: "Forecast update: [part], [part], and 1 more change." / "…, and [n] more changes." | **New** |
| —   | Digest email subject                                                                         | Forecast update for "[Trip title]" · Forecast updates for [n] of your trips                                                                  | **New** |
| —   | Digest email, per trip and footer                                                            | **[Trip title]** · [start date] – [end date] · [alert text] · **Open trip** · You're getting this because forecast alerts are on for these trips and notifications are off on your devices. To stop them, turn off Forecast alerts on the trip page. | **New** |

---

## 7. Architecture decisions (2026-12-02)

| #   | Decision                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | An unverified Partner has 30 searches a day, can't buy and sees no reports until the email is confirmed.                                                         |
| C2  | Partner accounts can't be added to trips, can't save a copy and can't buy Plus. A Partner who wants to plan trips registers a separate user account.            |
| C3  | Admin is a flag on a normal verified user account. It adds the admin panel only; the admin can't open other people's trips, chats or AI conversations.          |
| C4  | After a downgrade, the editable trips are always the 2 oldest by hand and the oldest AI trip that still exist. Deleting one makes the next-oldest editable at once. |
| C5  | One public link per trip. A link created after revoking has a new token; the old one never works again.                                                          |
| C6  | Folders have no number limit, and a trip is in at most one of the user's folders.                                                                                |
| C7  | An AI message that fails because of the provider doesn't count against the user's daily limit.                                                                   |
| C8  | Geocoding budget: 8,000 requests a day (80% of Open-Meteo's 10,000 free calls).                                                                                  |
| C9  | The AI assistant's attraction lookups don't count against the user's daily search limit; they use the OpenTripMap budget.                                         |
| C10 | "Plan with AI" saves the AI trip at once, so it takes the Free AI slot then; the slot frees up only when that trip is deleted.           |
| C11 | The global Gemini budget resets at midnight Pacific time, together with Google's quota (9:00 Warsaw time for most of the year). Everything else, users' own AI limits included, resets at midnight Warsaw time. |
| C12 | A placement waiting for approval takes one of the city's 3 places. Its 30 days start at approval.                                                               |
| C13 | A placement not reviewed within 7 days of payment is refunded automatically, and its place frees up.                                                                 |
| C14 | A rejected placement is refunded.                                                                                                                |
| C15 | An admin can end a live placement early. It is not refunded.                                                                                                     |
| C16 | The public link shows only title, dates, attractions and forecast, as if the trip were a Free trip created by hand. "Save a copy" copies exactly that. Rating averages of the attractions are shown too (widened 2026-12-16, ratings spec); they are not trip data and are not copied. |
| C17 | Only link visitors can save a copy. Editors and viewers can't.                                                                                                   |
| C18 | When a budget is used up, the message says when the service is back (midnight Warsaw time; for Gemini, the time Google's day starts); when the provider is down, it doesn't. |
| C19 | When a Partner deletes their account, all their placements end at once with no refund, including those waiting for approval.                                    |
| C20 | Email budget split: alerts stop at 150 sent, priority 2 at 220, priority 1 can use all 290 (at least 70 kept for verification and reset).                        |
| C21 | The AI assistant uses Gemini 3.5 Flash Lite (500 requests a day on the free tier). The budget is 400 requests a day. One user message can need more than one request (function calling), so it counts requests, not messages. |
| C22 | The Partner reminder goes out 3 days before a placement ends.                                                                                                    |
| C23 | A reminder that can't be sent because the email budget is used up is tried again the next day until the placement ends. |
| C24 | When a city's 3 places are all waiting for approval, no end date is known yet, so the message is "This city has no free featured places right now. Check back in a few days." |

---

# Part 2: how (technical)

**Status:** part 2 draft for review (2026-12-02). Nothing here is built yet.
**Sources:** part 1, `docs/audit.md`, `docs/requirements.md`, decisions 0001–0004, the brief, the use cases, and the code at `b43683e` ("today").

Paths are relative to `server/src/` unless they start with `client/`, `scripts/` or `.github/`.

---

## 8. Server layout and request pipeline

### 8.1 Shared modules

Each module is the **only** place that does its job. Features call it and never re-implement it.

| Module           | Path                                                                      | Owns                                                                    |
| ---------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| PLANS            | `config/plans.js`                                                         | Every limit, budget and burst number (§10)                              |
| Plan resolution  | `utils/plan.js#planKeyOf(user)`                                           | Which plan applies (§10.2)                                              |
| Days             | `utils/days.js`                                                           | Warsaw and Pacific day keys, next midnight (§11.5)                      |
| Counters         | `services/usage.js`                                                       | Atomic daily counters (§11.4)                                           |
| quotaService     | `services/quotaService.js`                                                | The four checks for every provider call (§11)                           |
| Cache            | `services/cacheStore.js`                                                  | MongoDB cache. Replaces `utils/cache.js`                                |
| Rate-limit store | `middleware/rateLimitStore.js`                                            | Persistent burst-limiter counters (§12)                                 |
| Access           | `access/tripAccess.js`, `access/can.js`                                   | Every trip lookup for an access decision, every permission check (§13)  |
| Trips            | `services/tripService.js`                                                 | Save within plan limits, update with 409, delete cascade (§14, §15)     |
| Email            | `services/emailService.js`, `emails/*.js`                                 | Every email (§16)                                                       |
| Billing          | `services/billingService.js`, `services/stripeClient.js`                  | Stripe. `syncCustomer()` is the only writer of the plan fields of `user.stripe` (§17) |
| Placement status | `utils/placementStatus.js`                                                | The status a placement really has right now (§17.4)                     |
| Realtime         | `socket/index.js`, `socket/chatHandlers.js`, `socket/realtime.js`         | Socket.IO (§18). Services reach open pages only through `realtime.js`   |
| Chat             | `services/chatService.js`, `services/chatView.js`                         | The only users of the `Message` model; sender labels as status + name   |
| AI               | `services/aiService.js` (storage), `services/aiAssistant.js` (conversation), `services/geminiProvider.js` | The assistant; the provider sits behind one module (brief 3.6) |
| Jobs             | `routes/jobs.routes.js`, `services/alertService.js`, `services/placementJobs.js` | Endpoints called by GitHub Actions (§20)                          |
| Auth core        | `utils/authenticate.js`                                                   | Token → user, for `verifyJWT`, `optionalAuth` and Socket.IO             |

Prerequisites (built before everything else):

- **`fetchWithTimeout`** gains `{ method, headers, body }` for JSON POSTs (Brevo, Gemini). Secret header values go into `redact`; the URL is still never logged.
- **`authenticate(token)`**, extracted from `verifyJWT`: verifies HS256, loads the user, rejects users with `deletingAt`, checks `tokenVersion`. Returns the user or throws 401. **`optionalAuth`** treats any failure as a guest and never returns 401 (decision 0004).
- **`ApiError`** gains an optional `details` (§21).

### 8.2 Middleware order in `app.js`

1. `trust proxy`, helmet, cors.
2. **`POST /api/billing/webhook` with `express.raw()`.** It must come before `express.json()`, which would consume the body and break the signature check (§17.2).
3. `express.json({ limit: '100kb' })`, morgan, `GET /health`.
4. `/api` routers. Per route: burst limiter → auth (`verifyJWT`, `optionalAuth` or `requireJobToken`) → validators + `validate` → `requireTripAccess(action)` on trip routes → controller.
5. `notFound`, then `errorHandler` (last).

`server.js` wraps the app in `http.createServer`, attaches Socket.IO (§18) and listens.

### 8.3 API surface (new and changed)

- **Auth:** `POST /auth/register` (changed: needs `termsAccepted`, sends verification), `POST /auth/register-partner`, `POST /auth/login`, `GET /auth/me` (changed, §10.3), `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password`.
- **Account:** `PATCH /account { displayName?, termsAccepted? }`, `POST /account/password`, `DELETE /account` (§9.5).
- **Search:** `GET /geocode?q` (quotaService, returns `placeId`), `GET /attractions?lat&lng&start&end&place&radius` (optionalAuth, counting, ratings, placements; dates follow the trip rules with a past start allowed; a logged-in user's response adds `usage: { searchesToday }`).
- **Trips:** `GET/POST /trips` (`origin: 'manual' | 'ai'`; each listed trip has the caller's `role`, `isNew`, `memberCount` and, when shared with them, `ownerName`; no member list or link), `GET/PATCH/DELETE /trips/:id` (`GET` adds `access: { role, canEdit, editDeniedCode, canDelete, canShare, shareDeniedCode, canLeave }` from `can()`, `ai: { canSend, deniedCode, hasConversation, canTurnOn }`, for the owner `alerts: { enabled, canToggle, deniedCode, window: 'before' | 'checking' | 'ended' }` (`null` for everyone else), and clears the caller's `seenAt`; the trip carries `members: [{ userId, name, role, addedAt, email? }]` and `ownerName`, with emails and `link` only for the owner, never the raw `members`, `formerMembers` or `shareLink`); members: `POST /trips/:id/members { email, role }` (→ `{ member, emailSent }`), `PATCH/DELETE /trips/:id/members/:userId`, `POST /trips/:id/leave`; link: `POST/DELETE /trips/:id/link` (POST returns the existing link if there is one); `GET /trips/:id/messages`, `POST /trips/:id/ai` (turn into an AI trip), `GET/POST /trips/:id/ai/messages`, `PATCH /trips/:id/alerts { enabled }` (`can(toggleAlerts)`; on starts a new baseline; turning off the user's last trip with alerts on deletes their push subscriptions; an ended trip 409 `TRIP_ENDED`), `PATCH /trips/:id/folder`.
**Comparison:** `GET /trips/compare?ids=<id>,<id>[,<id>]` (Plus only, `PLUS_REQUIRED` before the ids are read; the count from `PLANS[plan].compare`, no duplicates, else 400; each trip through `can(compare)`). Answers 200 `{ trips }` in the order asked: `{ _id, title, destination { name, country, latitude, longitude, timezone }, startDate, endDate, role, ownerName? (shared trips), attractionCount, ratings { sum, count, ratedPlaces } }`, or `{ _id, gone: true }` for a trip that is missing or not the caller's (the same answer). Rating sums are unrounded, so the page's weighted average is exact.
- **Public:** `GET /public/trips/:token`, `POST /public/trips/:token/copy` (login required).
- **Folders** (Plus only, `PLUS_REQUIRED` otherwise): `GET /folders` (`{ folders: [{ _id, name }] }`), `POST /folders { name }` (201 `{ folder }`), `PATCH /folders/:id { name }`, `DELETE /folders/:id` (its trips go to Unsorted). `PATCH /trips/:id/folder { folderId | null }` (`can(fileInFolder)`, the caller's own entry only, no `version` bump). On Plus `GET /trips` adds the caller's `folderId` per trip (a gone folder reads as `null`); `/me` `trips.hasFolders` on every plan. **Ratings:** `GET /ratings?xid&before` (reviews panel: own rating, others' reviews 20 a page), `GET /ratings/summary?xids` (averages for up to 50 xids: trip page, public link page, AI cards), `POST /ratings` (create or update own), `DELETE /ratings/:xid`. Reads are public (`optionalAuth`); writes need a verified account of type `user` (`EMAIL_NOT_VERIFIED`, `PARTNER_NO_RATINGS`).
- **Billing:** `POST /billing/checkout`, `/sync`, `/portal` (`trips` limiter → `verifyJWT` → `billing` limiter per user), `/webhook` (in `app.js`). `GET /plans` (public, `public` limiter): `{ free, plus, prices: { month, year } | null, testMode }` from PLANS and the cached Stripe prices, for `/plus` and the plan picker.
- **Partner:** `GET /placements/availability?place`, `POST /placements/checkout`, `GET /placements`, `POST /placements/:id/click`, `GET /reports?place&name&from&to&format`.
- **Admin:** `GET /admin/usage`, `GET /admin/placements?status`, `POST /admin/placements/:id/approve|reject|end`.
- **Push:** `GET /push/key`, `POST/DELETE /push/subscriptions`. **Jobs:** `GET /jobs/alerts/locations`, `POST /jobs/alerts/forecasts`, `POST /jobs/maintenance`.
- **Removed:** `GET /weather` and the server's `getForecast` (decision 0005). `utils/forecast.js` stays: the parity test, the AI forecast check and alerts use it.

Only GET, POST, PATCH and DELETE with the `Content-Type` and `Authorization` headers are used, so the CORS config doesn't change.

### 8.4 Changes to today's behaviour

- **`/api/attractions` needs `start` and `end`** to count a search once per place and dates (0004). Today's client sends only `lat`, `lng`, `radius`. Until the new client is live (the server merges first), a request without dates counts with the dates `-`, so once per place per day.
- **Search page** waits for the attractions response before showing anything (0004 §3); today weather and attractions load independently.
- **`Trip.user` becomes `Trip.owner` + `members`** (§9.4). `PATCH /trips/:id` becomes the full edit with `version` (§14). No deployed client calls PATCH, so this is safe.
- **Past trips stay editable:** on PATCH, the "start not in the past" rule applies only when the start date changes.
- **JWT** gains a `tv` claim. Tokens without it read as `tv: 0`, so nobody is logged out by the deploy.
- **Removed:** `utils/cache.js`, `publicApiLimiter`, `ApiError.isOperational` (never read, audit §8 Group 4).

---

## 9. Data model

### 9.1 Collections

| Collection     | Holds                                                    | Cleanup                                              |
| -------------- | -------------------------------------------------------- | ---------------------------------------------------- |
| `users`        | Accounts, plan state, push subscriptions                 | Account deletion (§9.5)                              |
| `trips`        | Trips, members and roles, origin, public link, alerts    | By the user                                         |
| `messages`     | Group chat, including forecast system messages           | With the trip                                        |
| `aimessages`   | AI conversation per trip                            | With the trip                                        |
| `ratings`      | Stars and reviews                                        | By the user, or account deletion                     |
| `folders`      | Personal folders (membership is on `Trip.members`)       | By the user, or account deletion                     |
| `placements`   | Featured placements and payment state                    | Kept (small; the Partner's history)                  |
| `searchlogs`   | Anonymous raw searches (brief 3.13)                      | TTL 30 days                                          |
| `searchdaily`  | Daily search counts per place, for reports               | Kept                                                 |
| `usage`        | Personal daily counters and global budgets               | TTL: next Warsaw midnight; budgets after 31 days     |
| `searchkeys`   | "Already counted today" keys                             | TTL next Warsaw midnight                             |
| `cache`        | Provider responses (geocoding, attractions)              | TTL per entry                                        |
| `ratelimits`   | Burst-limiter windows                                    | TTL at window end (≤ 1 h)                            |
| `authtokens`   | Verification and reset tokens (hashed)                   | On use; TTL 24 h / 30 min                            |
| `stripeevents` | Processed Stripe event IDs                               | TTL 30 days                                          |

MongoDB deletes TTL documents about once a minute, not on time, so every read of a TTL collection also filters on `expiresAt > now`. Every new model goes into `MODELS` in `scripts/sync-indexes.js` (DoD).

### 9.2 Fields and indexes

**User**

```
email, passwordHash (select: false)   today
displayName        String ≤ 60, optional. Asked for when the user first opens a chat (§18)
accountType        'user' | 'partner'. Set at sign-up, never changes
emailVerifiedAt    Date | null
isAdmin            Boolean. Set by hand in the database (C3)
tokenVersion       Number. JWT claim `tv`; +1 on password reset or change
termsAcceptedAt    Date | null. 18+ / Privacy Policy checkbox (NFR-G4); null for MVP users until they accept
ownedTrips         { manual, ai }. Saved owned trips by bucket; copies count as manual (§15)
stripe             { customerId, subscriptionId, status, priceId, currentPeriodEnd, cancelAtPeriodEnd, endedAt, syncedAt }
                   Written only by billingService.syncCustomer (§17)
pushSubscriptions  [{ endpoint, p256dh, auth, createdAt }], at most 5
deletingAt         Date | null (§9.5)
```

Indexes: `email` unique (exists); `stripe.customerId` unique, partial.

**Trip**

```
owner            ObjectId → User. Replaces `user`; both are written until the contract step (§9.4)
origin           'manual' | 'ai' | 'copy'. Set on save, never changed
title            String ≤ 100
destination      { name, country, latitude, longitude, timezone, placeId }. timezone and placeId are new
startDate, endDate, notes, savedAttractions (≤ 50, array order = the user's order)   today
members          [{ user, role: 'owner'|'editor'|'viewer', addedAt,
                    seenAt,      // null = "New" badge (UC-2 step 7)
                    lastReadId,  // chat: last read message _id; on add, an id made from addedAt
                    folder }]    // this member's folder (C6)
                 At most 8; exactly one 'owner', the same user as `owner`
formerMembers    [{ user, name, reason: 'removed'|'left', at }] ≤ 50. Chat labels; `name` is the name at the time they left
shareLink        { token, createdAt } | null. One per trip (C5)
version          Number. Content version for 409 (§14)
alerts           { enabled, since, planRef, days: [{ date, owner, chat }], lastCheckedAt }
                 since: set on every turn on. planRef: the owner's stripe.subscriptionId at the last run;
                 a different one drops all days (new baseline after Plus comes back).
                 owner / chat: references { rain (Boolean side), tempMax, snow, storm } per trip day: what the
                 owner / the chat last heard; each part set at its baseline or its last alert. chat only on shared trips
copiedFrom       ObjectId | null. Information only
```

The owner is also a member, so "trips I can see" is one query on `members.user`. Folders are per member, so a trip is in at most one folder per user (C6), and deleting a trip removes it from every folder.

| Index                                                    | Used by                                          |
| -------------------------------------------------------- | ------------------------------------------------ |
| `{ owner: 1, origin: 1, createdAt: 1 }`                  | Plan limits, the C4 editable set (§13.1)         |
| `{ 'members.user': 1, createdAt: -1 }`                   | My Trips and every access lookup                 |
| `{ 'shareLink.token': 1 }` unique, partial               | Public link                                      |
| `{ 'alerts.enabled': 1, endDate: 1 }` partial            | Alert job                                        |
| `user`, `{ user: 1, createdAt: -1 }`                     | Today's; dropped by hand in the contract step    |

**Message:** `trip, sender (User | null), kind 'user'|'system', text (1–1,000), clientId (≤ 64, makes Retry idempotent, UC-3 E2), createdAt`. Indexes `{ trip: 1, _id: 1 }`, `{ trip: 1, sender: 1, clientId: 1 }` unique, and `{ sender: 1 }` (account deletion), both partial on `sender` being an ObjectId. Sender names are resolved on read: a member's `displayName`; a former member's `formerMembers.name` with "(removed from the trip)" or "(left the trip)"; no name, or a sender in neither list, shows "A Wandr user"; `sender: null` on a user message shows "Deleted user".

**AiMessage:** `trip, author (User | null), role 'user'|'assistant', text (user ≤ 2,000), suggestions [{ xid, name, latitude, longitude, kind }] ≤ 10, clientId (≤ 64, user messages only, makes a retry idempotent), createdAt`. Indexes `{ trip: 1, _id: 1 }`, `{ trip: 1, author: 1, clientId: 1 }` unique, and `{ author: 1 }` (account deletion), both partial on `author` being an ObjectId. An assistant message has `author: null`; a user message with `author: null` shows "Deleted user". Other names are resolved on read as for **Message**.

**Rating:** `user, xid (≤ 64), rating (1–5), review (≤ 500, trimmed, absent when empty), editedAt (set only when stars or text change), createdAt, updatedAt`. Indexes `{ xid: 1, user: 1 }` unique (brief 3.5), `{ user: 1 }`, `{ xid: 1, _id: -1 }` partial on reviews with text (panel paging). Saved by one upsert. Averages: one aggregation over the xids of a response (≤ 30 from `/attractions`, ≤ 50 from `/ratings/summary`), rounded to one decimal, not cached, so a new rating shows at once.

**Folder:** `user, name` (trimmed, ≤ `LIMITS.folderNameMaxChars`; "Unsorted" reserved in any case). Index `{ user: 1, name: 1 }` unique and case-sensitive, so names differing only in case may coexist.

**Placement**

```
partner, place { placeId, name, country, latitude, longitude }, attraction { xid, name, latitude, longitude, kind }
status       'checkout' | 'waiting' | 'live' | 'rejected' | 'not_reviewed' | 'ended' | 'ended_early' | 'checkout_expired'
holdsPlace   Boolean. true while checkout, waiting or live
slot         0 | 1 | 2. Which of the city's 3 places it holds
stripe       { checkoutSessionId, paymentIntentId, refundId }
checkoutExpiresAt, paidAt, reviewDeadline (paidAt + 7 d), approvedAt, endsAt (approvedAt + 30 d), endedAt, reminderSentAt
stats        { impressions, clicks }
```

Indexes: **`{ 'place.placeId': 1, slot: 1 }` unique, partial on `holdsPlace: true`** (makes "3 per city" atomic, §17.4); `{ status: 1, reviewDeadline: 1 }`, `{ status: 1, endsAt: 1 }`, `{ partner: 1, createdAt: -1 }`, `stripe.checkoutSessionId` unique partial.

**Small collections:**

- **SearchLog** (anonymous): `placeKey, searchedOn (Warsaw day), startDate, endDate, createdAt`. No user ID, no IP, and no text from the browser. TTL 30 days.
- **SearchDaily:** `day, placeKey, travelMonth ('YYYY-MM'), count`, unique on `{ day, placeKey, travelMonth }`. Incremented with each SearchLog insert, so reports never read raw records. Reports are requested by `placeId`, which the Partner picks through our geocoding, and the report page and the PDF/CSV export are labelled with the name from that geocoding result (sent as `name`, ≤ 100 characters; it appears only in that Partner's own download and is never stored). Place names are never stored from search requests.
- **Usage:** `{ _id, count, expiresAt }`. `_id` is `search:u:<userId>:<day>`, `search:g:<ipHash>:<day>`, `ai:<userId>:<day>`, `alertEmail:<userId>:<day>` (expire at the next Warsaw midnight), or `budget:<service>:<day>` (kept 31 days for the admin panel, NFR-F7; Gemini on the Pacific day).
- **SearchKey:** `{ _id: HMAC(subject|placeKey|start|end|day), expiresAt }`. The hash reveals neither the subject nor the place.
- **CacheEntry:** `{ _id: 'geo:<query>' | 'otm:<lat2>,<lng2>:<radius>', value, notFound, expiresAt }`. No user ID or IP.
- **RateLimit:** `{ _id: '<limiter>:<ipHash|userId>', count, resetAt, expiresAt }`.
- **AuthToken:** `{ user, purpose: 'verify'|'reset', tokenHash (SHA-256, unique), expiresAt }`.
- **StripeEvent:** `{ _id: event.id, type, processedAt, expiresAt (30 days) }`.

### 9.3 Size against 512 MB (NFR-F4)

The budgets bound the largest collections: geocoding cache ≤ ~56,000 entries under 1 KB (8,000 new a day × 7 days); attractions cache ≤ 4,500 entries of ~6 KB; search logs 30 days; chat grows with real use and goes with the trip. Expected total: well under 100 MB.

### 9.4 Migration of existing MVP data

`scripts/migrate-2026-12-model.js`: dry run by default, `--apply` to change data, idempotent (touches only documents without the new fields). On production only the user runs it: `mongodump` → dry run → `--apply` → `npm run indexes` → `npm run indexes -- --apply` (DoD).

1. **Expand:** deploy schemas with the new fields optional. New trips write both `user` and `owner`.
2. **Backfill trips:** `owner = user`, `title = destination.name` (cut to 100), `origin = 'manual'`, `members = [{ user: owner, role: 'owner', addedAt: createdAt, seenAt: createdAt }]`, `version = 0`, alerts off. **Users:** `accountType = 'user'`, `emailVerifiedAt = createdAt` (existing users count as verified), `tokenVersion = 0`, `ownedTrips` counted, `termsAcceptedAt = null`.
3. **Indexes:** `npm run indexes -- --apply` (never drops).
4. **Switch:** deploy the access module (§13); every trip query now uses `owner` and `members`.
5. **Contract** (later, by hand): `$unset` `user` on trips, drop `user_1` and `user_1_createdAt_-1`.

**Existing users (decided 2026-12-02):**

- **C4 applies as is.** A user with more than 2 trips is on Free: their 2 oldest stay editable and they can't save new trips (M8). The dry run lists how many users this affects.
- **18+ / Privacy Policy is asked at the next login.** `/me` returns `needsTerms: true` while `termsAcceptedAt` is null. The client then shows the blocking modal from part 1 §6.9 (the only other choice is Log out), and `PATCH /account { termsAccepted: true }` records it.

### 9.5 Account deletion (C19)

`DELETE /account` needs the password. Every step is idempotent, so a failed deletion can be retried:

1. Set `deletingAt`. `authenticate()` now rejects the user (no login, no socket).
2. **Stripe:** cancel an active subscription at once, no proration or refund. If Stripe fails: clear `deletingAt`, 503 `PAYMENTS_UNAVAILABLE` (M42), `PUSH_UNAVAILABLE` (`GET /push/key` without VAPID settings; the alerts switch falls back to email).
3. **Placements** holding a place become `ended_early`, no refund (C19, M31b).
4. **Owned trips:** emit `trip:deleted` (M21), delete their messages and AI messages, then the trip.
5. **Shared trips:** remove the user from `members`; their messages get `sender: null` and their AI questions `author: null` ("Deleted user"). Not added to `formerMembers`.
6. Delete ratings, folders, auth tokens, then the user. Counters and search keys expire on their own.

---

## 10. PLANS

### 10.1 One configuration module

`config/plans.js` is pure (no env reads, no npm imports), so tests and scripts can import it. It is the only file with a limit in it; the fixed limits live here too as `LIMITS` (part 1 §3.2 left that open).

```js
const NONE = Object.freeze({ manual: 0, ai: 0, total: 0 });

export const PLANS = Object.freeze({
  guest: {
    searchesPerDay: 30, trips: NONE, keepsDraft: true, aiMessagesPerDay: 0, aiScope: null,
    canRate: false, canBeMember: false, canCopy: false, canShare: false, maxMembers: 0,
    folders: false, compare: null, alerts: false, aiTripPrompt: null,
    canBuyPlus: false, canBuyPlacement: false, reports: false,
  },
  unverified: { /* as guest (C1) */ },
  free: {
    searchesPerDay: 60, trips: { manual: 2, ai: 1, total: 3 }, keepsDraft: false,
    aiMessagesPerDay: 5, aiScope: 'ownAiTrip', canRate: true, canBeMember: true, canCopy: true,
    aiTripPrompt: 'popup', canBuyPlus: true, /* sharing, folders, compare, alerts off */
  },
  plus: {
    searchesPerDay: 150, trips: { manual: null, ai: null, total: 100 }, // null = no own cap
    aiMessagesPerDay: 25, aiScope: 'aiTrips',       canShare: true, maxMembers: 8,
    folders: true, compare: { min: 2, max: 3 }, alerts: true, aiTripPrompt: 'small', /* … */
  },
  partner: { searchesPerDay: 60, trips: NONE, canBuyPlacement: true, reports: true /* rest off */ },
});

export const LIMITS = Object.freeze({
  chatMessageMaxChars: 1000, chatCounterFromChars: 900, chatPageSize: 50, chatCatchUpMax: 200, chatUnreadMax: 99, socketsPerUser: 5, socketFrameMaxBytes: 16 * 1024, chatClientIdMaxChars: 64, aiMessageMaxChars: 2000, reviewMaxChars: 500, ratingMin: 1, ratingMax: 5,
  tripTitleMaxChars: 100, attractionsPerTrip: 50, compareComfortC: { min: 18, max: 24 }, offlineTrips: 10, pushSubscriptionsPerUser: 5, verifyTokenHours: 24, resetTokenMinutes: 30,
  placement: { days: 30, placesPerCity: 3, reviewDays: 7, reminderDaysBefore: 3, checkoutHoldMinutes: 30 },
  alertEmailsPerDay: 1, aiTripPrompt: { perSearch: 1, notNowPerSession: 2 },
  alerts: { rainExpectedPct: 60, rainNotExpectedPct: 40, rainBaselineSplitPct: 50, tempDeltaC: 5, maxLocations: 500, changesInWords: 2, pushTtlHours: 24 },
  aiToolRoundsMax: 3, aiHistoryMessages: 10, geocodeNotFoundTtlHours: 24,
});

export const BUDGETS = Object.freeze({
  geocode: { perDay: 8000, zone: 'Europe/Warsaw' },               // C8
  opentripmap: { perDay: 4500, zone: 'Europe/Warsaw' },
  gemini: { perDay: 400, zone: 'America/Los_Angeles' },           // C11, C21
  email: { perDay: 290, zone: 'Europe/Warsaw', stopAfter: { 1: 290, 2: 220, 3: 150 } }, // C20
});

export const BURST = Object.freeze({ /* §12 */ });
```

Prices live in Stripe; price IDs come from env (§22).

### 10.2 Which plan applies

`utils/plan.js#planKeyOf(user)`, checked in order:

1. No user → `guest`.
2. `emailVerifiedAt` null → `unverified` (users and Partners, C1).
3. `accountType === 'partner'` → `partner`.
4. `stripe.status` is `active`, `trialing` or `past_due` → `plus` (Plus stays while Stripe retries a failed payment).
5. Otherwise → `free` (this includes `unpaid`, `canceled` and `incomplete_expired`).

`isAdmin` is separate and never changes the plan (C3).

### 10.3 The client gets it from `/me`

```json
{
  "user": { "_id": "…", "email": "…", "displayName": null, "accountType": "user", "emailVerified": true, "isAdmin": false, "needsTerms": false },
  "plan": { "key": "free", "limits": { "…": "PLANS.free" }, "fixed": { "…": "the LIMITS the UI needs" } },
  "usage": { "searchesToday": 12, "aiMessagesToday": 1, "resetsAt": "2026-12-02T23:00:00.000Z" },
  "trips": { "manual": 1, "ai": 0, "overFreeLimit": false, "sharedOwned": 0 },
  "billing": { "status": "active", "currentPeriodEnd": "…", "cancelAtPeriodEnd": false, "paymentFailed": false, "interval": "year", "currentPeriodEndDay": "2027-01-15", "endedAt": null }
}
```

`interval` comes from `priceId` against the env price IDs, `currentPeriodEndDay` is the Warsaw day of `currentPeriodEnd`, and `endedAt` is set once a subscription has ended (the key for the M27a banner). No Stripe IDs are sent. The client never hard-codes a limit: `maxLength`, trip counts and the AI allowance come from `plan`. Guests have no `/me`; limit errors carry `details.plan` (§21) so the client picks the right follow-up button.

---

## 11. quotaService

### 11.1 The four checks

Every server-side call that uses a provider quota goes through quotaService (NFR-S4, NFR-F1). Routes never call a provider service or `usage` directly. Cheapest check first:

| Feature                  | 1. Plan                      | 2. Personal daily limit          | 3. Cache                    | 4. Global budget              |
| ------------------------ | ---------------------------- | -------------------------------- | --------------------------- | ----------------------------- |
| `search` (`/attractions`) | `searchesPerDay > 0`        | Search counter, once per key     | `otm:` 24 h                 | `opentripmap`                 |
| `geocode`                | Everyone                     | None (0004)                      | `geo:` 7 d; "not found" 24 h | `geocode`                    |
| `aiLookup` (tool call)   | Passed by the AI message     | None (C9)                        | `otm:`, shared with search  | `opentripmap`                 |
| `aiMessage`              | `can(sendAI)`                | The **sender's** AI counter | None                        | `gemini`, per request (C21)   |
| `email`                  | The caller decides           | Alert email: 1 a day per user    | None                        | `email`, by priority (C20)    |

Outside quotaService (part 1 §4): the browser forecast (0003), map tiles, the runner's forecast, Stripe, web push, Socket.IO.

### 11.2 Interface

```js
quota.consumePersonal({ metric, subject, limit, onceKey }); // checks 1–2; → { counted } or 429
quota.refundPersonal({ metric, subject });                   // C7: provider failure doesn't count
quota.callProvider({ budget, cache, fetch });                // checks 3–4, per provider request
quota.run({ feature, actor, onceKey, cacheKey, fetch });     // the usual case: both
```

`actor = { planKey, subject }`; `subject` is `u:<userId>` or `g:<HMAC-SHA-256(SEARCH_IP_HASH_KEY, ip)>`. Raw IPs are never stored (D6).

`callProvider`:

1. **Cache** (`expiresAt > now`). A hit returns the value, or 404 again for a cached "not found". No budget used.
2. **In-flight de-duplication:** identical concurrent cold requests share one promise (memory; losing it on restart costs nothing). Closes that audit Group 4 item.
3. **Budget:** `incrementIfBelow('budget:<service>:<day>', perDay)`. Used up → 503 `<SERVICE>_BUDGET_EXHAUSTED` with `details.resetsAt` (C18).
4. **Fetch.** Success → write the cache. `NotFoundError` → cache `notFound` (short TTL), 404. Upstream error → nothing cached, error thrown; the budget stays counted because the request reached the provider.

### 11.3 Search and geocoding

**`GET /api/attractions`:**

1. `search` burst limiter (per IP) → 429 `RATE_LIMITED` (M3); doesn't touch the daily limit.
2. `optionalAuth` (never 401).
3. Validate: `lat`/`lng` via `parseCoord`; `start`/`end` strict ISO dates; `place` digits ≤ 12 (optional); `radius` from the allowed list.
4. **Personal check, before the cache:**
   1. `placeKey` = `om:<placeId>`, or `ll:<lat2>,<lng2>` without `place`.
   2. Insert `onceKey` = HMAC(`subject|placeKey|start|end|day`) into `searchkeys`. Already there → counted today; continue even if the limit is now reached (0004).
   3. New key → `incrementIfBelow('search:<subject>:<day>', searchesPerDay)`. Over → delete the key, 429 `DAILY_SEARCH_LIMIT` with `details: { plan, resetsAt }` (M1, + M2 for unverified).
   4. First count only: write `SearchLog`, `$inc` `SearchDaily`.
5. `callProvider` (`opentripmap`, key `otm:<lat2>,<lng2>:<radius>`).
6. Add from the database (not cached): rating averages and live placements for `placeKey`, pinned first and labelled "Sponsored"; each shown placement gets `impressions + 1`.

Opening a saved trip never counts: the trip page renders `savedAttractions` and never calls `/attractions`. Searching to add attractions while editing (UC-4 step 6) uses the same endpoint, so it counts.

**`GET /api/geocode`:** `geocode` burst limiter → `q` 1–100 chars, cache key `geo:` + query trimmed, lower-cased, spaces collapsed → `callProvider` (`geocode`). Found: 7 days. No match: cached `notFound` 24 h, 404 `GEOCODE_NO_RESULTS` (M38). Results gain `placeId` (Open-Meteo `id`), which the SearchBar puts in the URL as `place`.

### 11.4 Atomic counters

```js
// services/usage.js
export async function incrementIfBelow(id, limit, expiresAt) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await Usage.findOneAndUpdate(
        { _id: id, count: { $lt: limit } },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
        { upsert: true, new: true },
      );
      return { ok: true, count: doc.count };
    } catch (err) {
      if (err.code !== 11000) throw err;
      // The document exists at the limit, or two first-of-the-day upserts raced. Retry once.
    }
  }
  return { ok: false };
}
```

`decrement(id)` is `$inc: -1` where `count > 0` (refunds, C7). Check and increment are one operation, so parallel requests can't go over a limit.

### 11.5 Days

`utils/days.js` uses `Intl.DateTimeFormat` (no library): `dayKey(zone, now)` → `'YYYY-MM-DD'`; `nextMidnight(zone, now)` → `Date`, DST-safe. Warsaw for everything except the Gemini budget (Pacific, C11). Tested under several `TZ` values and across the March and October clock changes.

---

## 12. Burst rate limiters with persistent storage

Today's `MemoryStore` resets on every Render restart (audit §5). `middleware/rateLimitStore.js` implements the express-rate-limit `Store` interface on `ratelimits` (~60 lines, no dependency):

- **One round trip per hit:** an upsert with an update pipeline. Inside the window it increments; otherwise it starts a new one. `expiresAt = resetAt`.
- **Keys:** `<limiter>:<HMAC(ip)>` or `<limiter>:u:<userId>`. Windows ≤ 1 h (requirements §6.2).
- **Store errors propagate (500).** Failing open would switch off the login brute-force limit.
- **One instance per route group** (closes audit §6.7). Numbers in `BURST`: the same for every plan, never touching daily limits (part 1 §3.2). Agreed 2026-12-02:

| Limiter              | Key       | Limit                                  | Routes                                    |
| -------------------- | --------- | -------------------------------------- | ----------------------------------------- |
| `login`              | IP        | 10 failed / 15 min                     | `POST /auth/login`                        |
| `register`           | IP        | 5 / h                                  | both register routes                      |
| `resendVerification` | user + IP | 3 / h per user, 10 / h per IP          | resend verification                       |
| `forgotPassword`     | IP        | 5 / h                                  | forgot password                           |
| `forgotPasswordAccount` | user   | 3 / h, silent: the normal answer, no email | forgot password                       |
| `authToken`          | IP        | 20 / 15 min                            | verify email, reset password              |
| `geocode`            | IP        | 30 / 15 min                            | `/geocode`                                |
| `search`             | IP        | 30 / 15 min (M3)                       | `/attractions`                            |
| `trips`              | IP        | 200 / 15 min (today 100)               | `/trips`, `/folders`, `/ratings` writes, `/account` |
| `ratings`            | IP        | 120 / 15 min                           | `/ratings` reads (reviews, summary)       |
| `public`             | IP        | 60 / 15 min                            | `/public/*`, placement clicks             |
| `invites`            | user      | 20 / 15 min                            | `POST /trips/:id/members`                 |
| `ai`                 | user      | 10 / 5 min                             | `POST /trips/:id/ai/messages`             |
| `billing`            | user      | 10 / 15 min                            | checkout, sync, portal                    |
| `socketConnect`      | IP        | 20 / min                               | Socket.IO handshake                       |
| `jobs`               | IP        | 30 / h, before the token check         | `/jobs/*`                                 |
| `chatSend`           | user      | 10 / 10 s (memory, §18)                | `chat:send`                               |

Tests keep a fresh IP per test and the real limits; `trips` and `register` get tests when they move to the store (audit §8 Group 4).

---

## 13. `can()` and the access module

### 13.1 Loading the access context

`access/tripAccess.js` is the only code that looks up a trip for an access decision: `loadTripAccess({ tripId, user })` and `loadTripByShareToken({ token, user })` (role `link`).

1. **One query, always scoped to membership:** `Trip.findOne({ _id, 'members.user': user._id })`. A non-member gets nothing, so a bug in `can()` can't expose another person's trip.
2. **`role`** from the matching member entry. **`actorPlan`** = `planKeyOf(user)`. **`ownerPlan`** = `planKeyOf(owner)`; the owner is loaded only when it isn't the actor.
3. **`ownerTripEditable()`**, lazy: true when the owner has Plus, or the trip is in the owner's Free editable set (C4): the 2 oldest `manual`/`copy` trips plus the oldest `ai` trip. Two indexed `_id`-only queries per request, so a deletion makes the next-oldest editable at once.

### 13.2 `can(ctx, action)`

`access/can.js` is pure (apart from the lazy `ownerTripEditable()`) and returns `{ ok: true }` or `{ ok: false, status, code }`; `assertCan` throws the `ApiError`. The actions are part 1 §1.3:

| Action                        | Allowed when                                                                           | Denial → message                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `view`                        | owner, editor or viewer                                                                | 404 `TRIP_NOT_FOUND` → M20 (same whether it exists or not)                                               |
| `edit`                        | owner and `ownerTripEditable`; or editor and owner on Plus                             | viewer 403 `TRIP_VIEWER_READ_ONLY` (M23); editor, frozen 403 `TRIP_FROZEN` (M26); owner over limit 403 `TRIP_OVER_FREE_LIMIT` (M27) |
| `delete`                      | owner (always)                                                                     | 403 `NOT_TRIP_OWNER`                                                                                     |
| `share`                       | owner, owner on Plus                                                                   | Free owner with collaborators or a link 403 `SHARING_FROZEN` (M24); else 403 `PLUS_REQUIRED` (M12)       |
| `removeMember`, `revokeLink`  | owner (always)                                                                     | 403 `NOT_TRIP_OWNER`                                                                                     |
| `leave`                       | editor or viewer (always)                                                          | 403 `OWNER_CANNOT_LEAVE`                                                                                 |
| `readChat`, `readAI`          | any member                                                                             | 404 `TRIP_NOT_FOUND`                                                                                     |
| `sendChat`                    | any member, owner on Plus                                                              | 403 `CHAT_READ_ONLY` (M25)                                                                               |
| `sendAI`                      | `can(edit)` in an `ai` trip, and actor on Plus or the actor is the Free owner          | viewer or Free editor 403 `AI_EDITORS_WITH_PLUS_ONLY` (M33); else the `edit` denial; regular trip: Plus 403 `AI_TRIP_REQUIRED` (M67), Free owner 403 `AI_FREE_SCOPE` (M32) |
| `makeAi`                      | owner, regular trip, `can(edit)`; the Free AI slot is taken by `tripService.makeAi`    | collaborator 403 `NOT_TRIP_OWNER`; already AI 403 `ALREADY_AI_TRIP`; else the `edit` denial; Free slot taken 403 `TRIP_LIMIT_AI` (M6) |
| `copy`                        | role `link` (C17), verified, `accountType: 'user'`                                     | Partner 403 `PARTNER_NO_TRIPS` (M18); unverified 403 `EMAIL_NOT_VERIFIED` (M9); member 403 `COPY_NOT_ALLOWED` |
| `toggleAlerts`                | owner, owner on Plus                                                                   | 403 `PLUS_REQUIRED`                                                                                      |
| `fileInFolder`, `compare`     | any member, actor on Plus                                                        | 403 `PLUS_REQUIRED`                                                                                      |

Ratings, placements, reports and admin are checked by account type in small guards (`middleware/requireAccount.js`: `requireVerified`, `requireAccountType(type)`; later `requireAdmin`), not by `can()`. Ratings use `requireVerified` + `requireAccountType('user')`.

### 13.3 Rules

- **REST:** `requireTripAccess(action)` loads the context, calls `assertCan`, sets `req.tripCtx`. **Socket.IO** calls the same `loadTripAccess` + `can()` on every event (§18).
- **One access module:** only `access/`, `tripService`, `sharingService` (members and the public link), `accountService` and the job services import `Trip`. A test fails if `Trip.find|update|delete|count|aggregate` appears elsewhere.
- **Membership changes are atomic conditional updates.** An invite is `updateOne({ _id, 'members.user': { $ne: invitee }, 'members.7': { $exists: false } }, { $push: { members: entry } })`, so the 8-member limit (M15) holds under parallel invites.
- **Denials are 403 or 404, never 401** (the client logs out on 401).

### 13.4 Table test

`test/can.table.test.js` is **one table test** over every combination of role (owner, editor, viewer, link, none) × owner plan (free, plus) × actor plan (unverified, free, plus, partner) × trip state (editable, frozen; `origin` ai or manual) × action. The expected result of each row is written by hand from part 1 §1.2–§1.3, not computed from `can()`. A new action or role without rows fails the test. Integration specs then only check that each route and socket event calls the right action.

### 13.5 Public links

`routes/public.routes.js` uses `optionalAuth` and the `public` limiter.

- `GET /public/trips/:token` returns only what C16 allows: `title`, dates, `destination`, `savedAttractions`; the page reads rating averages from `GET /ratings/summary`. The page sets `referrerPolicy: no-referrer`.
- `POST /public/trips/:token/copy` needs a login and `can(copy)`, and saves through `tripService.create({ origin: 'copy' })` (§15), copying exactly what the page shows.
- Tokens: 32 random bytes, base64url. A link created after revoking has a new token (C5); revoking sets `shareLink: null`.

---

## 14. Edit conflicts (409)

- `GET /trips/:id` returns `version`. **"Save changes"** sends the whole editable state with it: `PATCH /trips/:id { version, title, startDate, endDate, notes, savedAttractions }`.
- The update is conditional: `findOneAndUpdate({ _id, 'members.user': me, version }, { $set: picked, $inc: { version: 1 } })`.
- If nothing matched, the trip is reloaded to find why: gone or not a member → 404 `TRIP_NOT_FOUND` (M21); `can(edit)` now false → its 403; otherwise someone saved first → **409 `TRIP_VERSION_CONFLICT`** (M23a), nothing overwritten.
- Only content edits bump `version`. Member, link, alert, folder, `seenAt` and `lastReadId` changes are separate atomic updates, so they never cause a false conflict.
- Not Mongoose `optimisticConcurrency`/`__v`: those work only with `save()`, and `__v` also changes on array operations.
- After a save, `trip:updated { tripId, version }` goes to the room, so other open pages can warn before their user saves.

---

## 15. Saving trips within plan limits

Check and save must be atomic, or two tabs could both save a Free user's last AI trip (M6). `tripService.create()` is the only code that saves a trip ("Save trip", "Plan with AI", "Save a copy"):

1. Unverified → 403 `EMAIL_NOT_VERIFIED` (M9); Partner → 403 `PARTNER_NO_TRIPS` (M18).
2. Bucket: `ai` for a trip created by "Plan with AI", else `manual` (copies count as manual).
3. **Reserve** with one conditional `$inc` on `user.ownedTrips`. Free: the bucket is below its limit and the user isn't over the Free limit in either bucket. Plus: `manual + ai < 100` (`$expr`).
4. If that fails, read the counts and return 403: `TRIP_LIMIT_OVER_FREE` (M8); `TRIP_LIMIT_MANUAL` with `details.aiSlotFree` true (M4) or false (M5); `TRIP_LIMIT_AI` (M6); `TRIP_LIMIT_PLUS` (M7).
5. Insert the trip; if the insert fails, `$inc: -1`.
6. On delete: after `deleteOne` succeeds, `$inc: -1` on the trip's bucket.

The migration script computes the counters and can be re-run to recount them.

---

## 16. emailService

### 16.1 Interface

```js
emailService.send({ priority, template, to, data });
// → { sent: true } | { sent: false, reason: 'BUDGET' | 'PROVIDER' | 'NOT_CONFIGURED' }
emailService.hasRoom(priority); // forgot password checks it before any lookup
```

1. **Budget:** one shared counter, `incrementIfBelow('budget:email:<day>', stopAfter[priority])`: priority 3 stops at 150, priority 2 at 220, priority 1 can use all 290 (C20).
2. **Render** `emails/<template>.js`: plain text + simple HTML, English (NFR-L1).
3. **Send** via Brevo's HTTPS API (`POST https://api.brevo.com/v3/smtp/email`, `api-key` redacted). Render blocks SMTP.
4. **Brevo failure:** decrement, return `PROVIDER`, log one `[email]` line with template and status; never the address, content or a token.

### 16.2 Callers

| Template            | Priority | Caller           | When the budget is used up                                                                                       |
| ------------------- | -------- | ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| `verifyEmail`       | 1        | Register, resend | Account still created; register returns `emailSent: false` with `emailError` (the resend code), resend 503 `EMAIL_BUDGET_EXHAUSTED` → M41 |
| `resetPassword`     | 1        | Forgot password  | `hasRoom(1)` checked **before** the lookup: false → M41 for everyone (NFR-S6); else the same 200 for every address, send not awaited |
| `tripShared`        | 2        | Invite (UC-2 9)  | Skipped; the "New" badge remains (UC-2 E5)                                                                       |
| `placementReminder` | 2        | Maintenance job  | `reminderSentAt` stays null; retried each run until the placement ends (C23)                                     |
| `forecastAlert`     | 3        | Alert job, only without push | Personal 1-a-day counter first, then the budget; dropped if either is full                           |

No other emails (part 1 §5). The share email says "[Owner name] shared …"; an owner without a `displayName` shows as "A Wandr user" (part 1 §6.7; never the email address).

### 16.3 Verification and reset tokens (NFR-S2)

- 32 random bytes, base64url; only the SHA-256 hash is stored (TTL 24 h verify, 30 min reset). Resending deletes older tokens of the same purpose.
- **Opening a link never uses the token.** Links are `${CLIENT_ORIGIN}/verify-email#token=…` and `/reset-password#token=…`: the fragment isn't sent to Vercel or any referrer. The page has a button that POSTs the token; it's consumed with `findOneAndDelete({ tokenHash, purpose, expiresAt: { $gt: now } })`, single-use even under parallel requests.
- Reset saves the new hash, increments `tokenVersion` (logs out every session) and deletes other reset tokens. Changing the password also increments it.
- Login for unknown emails and for accounts being deleted gets a dummy bcrypt compare (`utils/password.js#checkPassword`), so both answer like a wrong password (audit §8 Group 5).

---

## 17. Stripe

### 17.1 Wandr Plus

1. **`POST /billing/checkout { interval: 'month' | 'year', next? }`** (verified user, not already Plus → else 409 `ALREADY_PLUS`, so nobody pays twice; Partner → 403 `PARTNER_CANNOT_BUY_PLUS`). `ensureCustomer()` creates the customer if missing (only `metadata.userId`; Checkout asks for the email) with the idempotency key `customer-<userId>` and saves `stripe.customerId` once, the one write to `user.stripe` outside `syncCustomer()` (it isn't plan state). A Checkout Session of this customer that is still **open** is returned again (`{ url, reused: true }`), so one account pays once. Otherwise a new Session: `mode: 'subscription'`, price from env, `customer`, `client_reference_id`, `expires_at` 30–60 minutes ahead, `success_url: ${CLIENT_ORIGIN}/billing/success?session_id={CHECKOUT_SESSION_ID}&next=<path>`, `cancel_url: ${CLIENT_ORIGIN}/billing/cancelled?next=<path>` (`next` through `utils/safePath.js`, else `/trips`), and an idempotency key from user, interval, path and the 30-minute window, so two requests at once get the same Session. Returns `{ url, reused }`. Stripe down → 503 `PAYMENTS_UNAVAILABLE` (M42). Stripe's "limit customers to one subscription" Checkout setting is on as well (§24 risk 5).
2. **The success page calls `POST /billing/sync { sessionId }`.** The server retrieves the session, checks `session.customer` is the user's own (else 404 `CHECKOUT_SESSION_NOT_FOUND`), calls `syncCustomer()` and returns the plan. Until it's Plus, the page shows M31 and retries every 5 s for up to 30 s (7 calls, within the `billing` limiter).
3. **Billing page** (agreed 2026-12-02): "Plus until [date]" and M28/M29 from `/me`, plus `POST /billing/portal`, which returns a Stripe Customer Portal URL for card changes, invoices and cancel-at-period-end, returning to `/billing?from=portal`. No customer → 409 `NO_BILLING_ACCOUNT`.

### 17.2 The webhook: the only source of plan changes

```js
// app.js, before express.json()
app.post('/api/billing/webhook', express.raw({ type: 'application/json', limit: '512kb' }), stripeWebhook);
```

1. **Verify** with `stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET)`; bad signature → 400 `INVALID_SIGNATURE`, no details.
2. **Skip duplicates:** `event.id` already in `StripeEvent` → 200.
3. **Handle.** The payload only says *which* customer, session or placement; the state is always **re-fetched from Stripe**:
   - `checkout.session.completed` (subscription), `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed` → `syncCustomer(customer)`.
   - `checkout.session.completed` with `metadata.placementId` → retrieve the session; if `paid`, `checkout` → `waiting` with `paidAt`, `reviewDeadline`.
   - `checkout.session.expired` → a `checkout` placement becomes `checkout_expired` and frees its place.
   - Anything else → 200, ignored.
4. **Record** `StripeEvent` only after the handler succeeds (unique `_id`, TTL 30 days). If it throws → 500 and Stripe retries for up to 3 days.

**`syncCustomer(customerId)`** lists the customer's subscriptions (`status: 'all'`), picks the **oldest** live one (`active`, `trialing`, `past_due`), so two live subscriptions always give the same answer, or else the newest, and writes the plan fields of `user.stripe` (`currentPeriodEnd` from the subscription item). It is idempotent, so duplicate or out-of-order events can't leave a wrong plan; the event log only saves work. It is the only writer of those fields, and the success-page sync calls it too, so nothing can grant Plus that Stripe hasn't confirmed. When the plan key changes, `chat:state` goes to the user's shared trip rooms (§18).

**Stripe Dashboard setting (required so Plus ends after failed payments):** Billing → Subscriptions and emails → Manage failed payments → *If all retries for a payment fail* → **Cancel the subscription**. The default ("mark as unpaid") keeps the subscription alive, so `customer.subscription.deleted` never arrives and the user keeps a non-Plus `unpaid` status forever. `planKeyOf` already treats `unpaid` as Free (§10.2), but the setting is what makes Stripe close the subscription. Set it in test mode now and check it again in any new Stripe account.

**Secrets:** locally, `stripe listen --forward-to localhost:5000/api/billing/webhook` prints a CLI secret for `server/.env`; on Render, `STRIPE_WEBHOOK_SECRET` is the Dashboard endpoint's secret. Same variable, different values. The server refuses to start with an `sk_live_` or `rk_live_` key (requirements §7).

**Tests:** signed payloads from `stripe.webhooks.generateTestHeaderString`; the SDK uses `Stripe.createFetchHttpClient()` with a wrapper that looks up `globalThis.fetch` on every call, so every Stripe call hits the fetch guard and is stubbed per test (`test/helpers/stripeStub.js`). Only `billingService` and `stripeClient` import the SDK (`test/stripeGuard.test.js`). Cases: success, failure, cancellation, duplicate event, out-of-order events, and the webhook through the real `app.js` (catches a wrong middleware order).

### 17.3 Featured placements: lifecycle

1. **`POST /placements/checkout { place, attraction }`** (verified Partner, C1). Release expired holds for that place, then **claim a slot**: insert a `Placement` with `status: 'checkout'`, `holdsPlace: true`, `slot` 0, then 1, then 2; the partial unique index lets one holder per slot win. All three taken → 409 `CITY_FULL` with `details.nextFreeAt` (earliest live `endsAt`, or `null` when all are waiting, C24). **The place is held during the 30-minute Checkout** (decided 2026-12-02), so no one pays for a place that is gone.
2. **Checkout Session:** `mode: 'payment'`, `expires_at` 30 min, `metadata.placementId`. The webhook moves it to `waiting`.
3. **Approve:** `live`, `endsAt = approvedAt + 30 days` (C12). **Reject:** refund, `rejected`, `holdsPlace: false` (C14).
4. **Not reviewed in 7 days:** refund, `not_reviewed` (C13). **Ended early** (admin, C15, or account deletion, C19): no refund.
5. Impressions are counted when an attractions response includes the placement; clicks via `POST /placements/:id/click`.

A "city" is the Open-Meteo geocoding `placeId` (agreed 2026-12-02); old URLs without it fall back to rounded coordinates.

### 17.4 Placement status without waiting for the job

The maintenance job (§20.3) may run late or be skipped, so the stored `status` can be stale. **`utils/placementStatus.js#effectiveStatus(p, now)`** is a pure function that every reader uses instead of `p.status`:

| Stored     | Condition                                 | Effective status                     |
| ---------- | ----------------------------------------- | ------------------------------------ |
| `checkout` | `now > checkoutExpiresAt`                 | `checkout_expired` (place free)      |
| `waiting`  | `now > reviewDeadline`                    | `not_reviewed` (refund pending)      |
| `live`     | `now ≥ endsAt`                            | `ended` (not shown, place free)      |
| anything else |                                        | unchanged                            |

- **Attractions** show only placements whose effective status is `live`, so an overdue one disappears at `endsAt` exactly.
- **Partner panel and admin** show the effective status; the admin can't approve an overdue `waiting` placement.
- **Claiming a slot** first runs the same rules as conditional updates for that place, so a stale holder never blocks a sale.
- **The job** only persists these transitions and does the side effects (refund, reminder email). Both are conditional on the stored status, so running late or twice is safe.

The rules sit in one function with a unit test per row, so readers and the job can't disagree.

---

## 18. Socket.IO

- **Server:** `new Server(httpServer, { path: '/socket.io', cors: { origin: env.CLIENT_ORIGINS }, maxHttpBufferSize: LIMITS.socketFrameMaxBytes })` (16 KB). One Render instance (NFR-F5), so no adapter.
- **Client:** `client/src/lib/socket.js`. URL = `VITE_API_BASE_URL` without `/api`; in development the Vite proxy gets `'/socket.io': { target, ws: true }`. `auth: (cb) => cb({ token })` reads localStorage on every (re)connect.
- **Handshake (`io.use`):** `socketConnect` limiter → `authenticate(token)` → `userId` and the token's `exp` into `socket.data`. On failure `next(new Error('UNAUTHORIZED'))` (`RATE_LIMITED` over the limit, `INTERNAL` if the limiter store or the database fails; never fail-open); the client doesn't log out on that, it calls `/auth/me`, which returns 401 only if the token really is invalid.
- **On connect** the socket joins `user:<id>`; at most 5 sockets per user: the oldest gets `session:replaced` (M64) and is disconnected by the server, so it doesn't reconnect by itself.
- **Name before chat (decided 2026-12-02):** `displayName` stays optional. When a user without one opens a chat for the first time, the client asks for a name with the part 1 §6.7 prompt (`PATCH /account { displayName }`) before joining. The server enforces it: `chat:send` from a user without a name gets `NAME_REQUIRED`.

| Client → server | Payload                      | Checks on **every** event                                                                     | Result                                                                                   |
| --------------- | ---------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `chat:join`     | `{ tripId }`                 | `loadTripAccess` + `can(readChat)`                                                            | Joins `trip:<id>`; ack `{ ok, readOnly }`                                               |
| `chat:leave`    | `{ tripId }`                 | —                                                                                             | Leaves the room                                                                          |
| `chat:send`     | `{ tripId, text, clientId }` | token not expired; user reloaded; has a name; `can(sendChat)`; text 1–1,000; UUID `clientId`; `chatSend` burst | Insert (idempotent by `clientId`) → `chat:message` to the room → ack `{ message }`. Failure → ack `{ error }`, "Not sent" + Retry with the same `clientId` |
| `chat:read`     | `{ tripId, messageId }`      | `can(readChat)`                                                                               | Moves that member's `lastReadId` forward (never back)                                    |

Server → client: `chat:message` (also forecast system messages), `ai:message { tripId, messages }` (a question and its answer), `chat:removed { tripId }` (M22, close the chat), `chat:state { tripId, readOnly }` (owner's plan changed, M25), `trip:updated { tripId, version }`, `trip:deleted { tripId }` (M21), `session:replaced` (M64). `syncCustomer` emits `chat:state` to every room of the owner's trips when the plan key changes.

- **The trip page joins `trip:<id>` on mount**, whatever tab is open, so the Chat tab counter, `trip:updated`, `trip:deleted` and `chat:removed` (M22 on every tab) reach it.
- **`can()` runs on every event**, so removal and the owner's downgrade apply to the next message on an open connection. On remove, leave, trip deletion and account deletion: `io.in('user:<id>').socketsLeave('trip:<id>')`, then `chat:removed`.
- **Missed messages:** the client keeps the last message `_id`; on `connect` (also after a server restart) it re-joins and calls `GET /trips/:id/messages?after=<lastId>` (≤ 200, with `hasMore`), repeating while `hasMore` is true, merging by `_id`. The first load uses `?before=` pages of 50; with unread messages it starts at `after=<lastReadId>` and the page loads older ones with `before=`.
- **Unread counters:** `GET /trips` counts messages with `_id > lastReadId` and `sender` ≠ the reader (system and deleted users' messages count), shared trips only; counting stops at `chatUnreadMax + 1`, shown as "99+". `GET /trips/:id` adds the caller's `lastReadId` and unread count.
- **Limits:** 1,000 characters (trimmed UTF-16 length, the same count on the client) plus a 16 KB frame cap; `chatSend` is an in-memory bucket per user (it protects a live connection, which ends with the process anyway); unknown events are ignored.

---

## 19. AI assistant

### 19.1 Request

`POST /trips/:id/ai/messages { text, clientId, forecast }`

- **Coordinates come from the stored trip** (`destination.latitude/longitude/timezone`), never from the browser. The tool calls and the prompt use only those.
- **The forecast comes from the browser** (decision 0003: the server doesn't fetch it):

  ```json
  { "timezone": "Europe/Warsaw", "daily": [{ "date": "2026-12-05", "tempMax": 3, "tempMin": -2, "weatherCode": 61, "precipitationProb": 80, "windMax": 20 }] }
  ```

Validation (express-validator, every field bounded):

- `text`: 1–2,000 characters (`LIMITS.aiMessageMaxChars`, part 1 §3.2). Too long → 400 `VALIDATION_ERROR`; the client blocks it first with the part 1 §6.5 message.
- `forecast`: `null`, or `timezone` passing `isValidTimeZone` and equal to the trip's timezone (when stored), and `daily` with ≤ 7 items: strict `YYYY-MM-DD`, unique, ascending, from yesterday to today + 7; integers in range (temperatures −90…60, probability 0–100, wind 0–500); `weatherCode` a key of `WMO_CODES`.
- No free text from the browser reaches the prompt except `text`. The server builds the weather words from `weatherCode` with `wmoCodeToText`.
- Days outside the trip are dropped. A trip starting more than 7 days ahead must send `null`, and the prompt says no forecast is available yet (brief 3.6).

`GET /trips/:id/ai/messages` (`can(readAI)`, pages as chat) also returns `{ canSend, deniedCode, remainingToday, limit, budgetAvailable, resetsAt }`, so the panel opens in the right state (M34 before anyone sends). `canSend` and `deniedCode` come from `can(sendAI)`, never the client.

### 19.2 Pipeline

1. `verifyJWT`, `ai` burst limiter, validators.
2. `loadTripAccess` + `can(sendAI)`.
3. A `clientId` already stored for this sender returns the stored pair; nothing is counted again. Otherwise `consumePersonal({ metric: 'ai', subject: sender, limit: aiMessagesPerDay })`. Over → 429 `AI_DAILY_LIMIT` with `details.plan` (M32a/M32b).
4. **Gemini loop**, up to `aiToolRoundsMax + 1` requests. Each: `callProvider({ budget: 'gemini' })` on the Pacific day (used up → 503 `AI_BUDGET_EXHAUSTED`, `details.resetsAt`, M34), then the request (20 s timeout). Tools: `searchAttractions` (`callProvider` with `opentripmap` and the shared `otm:` cache, never a counted search, C9), `getRatings` (database), `proposeAttractions` (structured suggestions).
5. **Success:** store both messages, emit `ai:message` to the room (every member can read it), return the answer.
6. **Gemini fails, refuses or times out, or the budget runs out mid-loop:** `refundPersonal` (C7), nothing stored, 503 `AI_UNAVAILABLE` (M34a) or `AI_BUDGET_EXHAUSTED` (M34). Budget requests already made stay counted; Google counted them too.

### 19.3 Provider

`services/geminiProvider.js` calls `POST https://generativelanguage.googleapis.com/v1beta/models/<GEMINI_MODEL>:generateContent` through `fetchWithTimeout` (no SDK). The key goes in the `x-goog-api-key` header, never the URL. `maxOutputTokens` caps the answer. The system instruction holds the trip title, destination, dates, the forecast summary (or "not available yet") and the rules: suggest only places the tools returned, ask for no personal details. History: the last 10 messages. Suggestions join the trip only when the user confirms, through a normal `PATCH` with `version` (§14).

### 19.4 "Plan with AI" (C10, decided 2026-12-02)

There are no drafts. "Plan with AI" saves an AI trip at once: `POST /trips { …, origin: 'ai' }` through `tripService.create()` (§15), which takes the Free AI slot then (M6 if it is taken), and opens the trip with the assistant (C10). The Free popup says "This creates your 1 free AI trip" (part 1 §6.5).

---

## 20. Background jobs

Render's free plan has no cron, so GitHub Actions calls protected endpoints. Scripts live in `server/scripts/jobs/` (Node 22 `fetch`, no dependencies; the alerts runner reuses the pure `FORECAST_PARAMS`).

| Workflow                            | Schedule                                                   | Calls                                                                   |
| ----------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `.github/workflows/alerts.yml`      | `0 4 * * *` (05:00/06:00 Warsaw) + `workflow_dispatch`     | `GET /jobs/alerts/locations` → Open-Meteo → `POST /jobs/alerts/forecasts` |
| `.github/workflows/maintenance.yml` | `17 * * * *` (hourly) + `workflow_dispatch`                | `POST /jobs/maintenance`                                                |

**Public repository (decided 2026-12-02):** Actions minutes are free on public repositories, so maintenance runs **hourly**. This keeps refunds and reminders timely; the placement status itself never waits for the job (§17.4). Two consequences:

- **Logs are public.** Job scripts print only counts (e.g. "3 placements ended"), never response bodies, IDs or emails. `JOBS_TOKEN` is a repository secret, which GitHub masks in logs.
- **GitHub disables scheduled workflows after 60 days without repository activity.** Any commit re-enables the timer; the admin panel shows the time of the last job run, so a stopped schedule is visible.

GitHub may also delay or skip runs, so alerts are best effort (brief 3.12).

### 20.1 Job authentication

`requireJobToken`: `Authorization: Bearer <JOBS_TOKEN>`, compared with `crypto.timingSafeEqual` on SHA-256 digests. `JOBS_TOKEN` ≥ 32 characters; unset → job routes return 404. Own limiter, no CORS (server to server). The server is kept warm by the UptimeRobot ping, so there is no cold start. The runner allows 30 s per request (the forecasts POST can cover up to 500 locations) and retries once on a network error or 5xx, e.g. during a deploy restart.

### 20.2 Forecast alerts (brief 3.12)

Rules agreed 2026-12-17 (forecast alerts spec A1–A14). The comparison and the text are pure in `utils/alertRules.js`.

1. **`GET /jobs/alerts/locations`:** saved trips with alerts on, owner on Plus, `endDate ≥ today − 1` and `startDate ≤ today + 7` (UTC, loose; the exact days come from the forecast in step 3), grouped by location (2 decimals) + timezone (`auto` for a trip without one) → `[{ key, latitude, longitude, timezone }]`, sorted by the soonest trip start, ≤ 500 (the rest wait a day). No user data (requirements §6.3).
2. **The runner** fetches one forecast per location from Open-Meteo (`FORECAST_PARAMS`, ~1 request/s, 7 days from the location's today), skipping failures. Why the runner and not the server: decision 0005.
3. **`POST /jobs/alerts/forecasts { forecasts: [{ key, daily }] }`** (≤ 500, each checked like the AI forecast, `utils/aiForecast.js`; the route has its own 512 kb JSON limit). For every trip at that key, `alertService`:
   1. Compares each trip day that is in the forecast (so only today and later, in the destination's time zone) with that day's references, part by part. A part without a reference only stores a baseline; so do new days after a date change, days entering the forecast and, after a different `planRef`, every day. A missing value keeps the reference.
   2. A **significant change** of a part: rain moves from the "not expected" side to ≥ 60% or from the "expected" side to ≤ 40% (a 41–59% baseline counts as "expected" from 50%); the daily high moves 5 °C or more; snow or storm turns on or off. Only that part's reference is updated. When snow changes, that day's rain part is left out of the text. Numbers in `LIMITS.alerts`; snow and storm codes in `utils/weatherCodeMap.js`.
   3. Builds one text per trip (§6.21): "Forecast update: rain is now expected on Sat, Dec 14." Order storm, snow, rain, temperature, earliest day first; 2 parts in words, then "and [n] more changes".
   4. Groups changed trips by owner and sends web push to the owner's subscriptions (`{ userId, tripId, title: trip title, body: text }`). 404/410 removes that subscription. Delivered → owner references saved. No subscriptions, or all gone → the trip joins the owner's digest. Any other failure → no email, owner references kept, so the next run pushes it again.
   5. Digest: one `forecastAlert` email per owner listing the trips (priority 3, personal 1-a-day counter first, refunded when not sent). Sent or dropped, those owner references are saved.
   6. On a shared trip, the text built from the chat references goes in as a system chat message (`sender: null`, `kind: 'system'`) and is emitted; chat references saved.
   7. Saves each trip with one conditional update on `alerts.enabled` and the loaded `alerts.since`, so turning alerts off or on during the run wins; sets `lastCheckedAt`. A second run the same day sends nothing new.
   8. Deletes the push subscriptions of users with no trip that has alerts on and hasn't ended. Answers and logs counts only.

### 20.3 Maintenance

`POST /jobs/maintenance` persists the §17.4 transitions and does their side effects. Each step is a conditional update on the stored `status`, so it is idempotent:

1. `checkout` past `checkoutExpiresAt` + 5 min → `checkout_expired` (covers a lost webhook).
2. `waiting` past `reviewDeadline` → refund → `not_reviewed` (C13).
3. `live` past `endsAt` → `ended`.
4. `live` with `endsAt − 3 days ≤ now` and no `reminderSentAt` → reminder (priority 2); retried next run if the budget is out (C22, C23).

---

## 21. API error format

The format exists today (Group 1); this makes it the rule.

```json
{ "error": { "message": "…", "code": "DAILY_SEARCH_LIMIT", "details": { "plan": "free", "resetsAt": "2026-12-02T23:00:00.000Z" } } }
```

- **`code`** on every error Wandr raises. **All user-facing error text lives in one file, `client/src/lib/messages.js`** (decided 2026-12-02), which holds part 1 §6 word for word and picks the text by `code` (and the page, where one code has two messages). The server's `message` is a short developer note that is never shown to users, so changing a user message means editing only `messages.js`. On 5xx outside development it stays "Internal Server Error". An unknown code shows M43.
- **`details`** (optional) holds only whitelisted values that never come from user input: `resetsAt`, `plan`, `aiSlotFree`, `nextFreeAt`. It's kept on 5xx because M34, M35a, M37a and M41 need it; the client shows `resetsAt` in Warsaw time.
- **`stack`** only with `NODE_ENV=development`. 429s keep the `RateLimit-*` headers. Socket.IO acks use the same `{ error: { message, code } }`.
- **401 only** for a missing, invalid, expired or revoked token on a route that needs login. Every access denial is 403 or 404.

**Codes** (status → message):

- **400:** `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_ID` → the field message or M43; `INVALID_SIGNATURE` (Stripe webhook only); `NAME_REQUIRED` → the name prompt (part 1 §6.7); `TOKEN_INVALID` (verify or reset link expired, used or unknown); `WRONG_PASSWORD` (current password wrong on change password or account deletion, counted by the `login` limiter, never 401); `FOLDER_NAME_EMPTY` (M73), `FOLDER_NAME_TOO_LONG` (M73a), `FOLDER_NAME_RESERVED` (M73c).
- **401:** `NO_TOKEN`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `USER_NOT_FOUND` → the client logs out.
- **403:** `EMAIL_NOT_VERIFIED` (M9/M10/M11 by context); `TRIP_LIMIT_MANUAL` (M4/M5), `TRIP_LIMIT_AI` (M6), `TRIP_LIMIT_PLUS` (M7), `TRIP_LIMIT_OVER_FREE` (M8); `PLUS_REQUIRED` (M12, M74, M77, M86 or an upgrade prompt, by context); `PARTNER_NO_TRIPS` (M18); `TRIP_VIEWER_READ_ONLY` (M23), `TRIP_FROZEN` (M26), `TRIP_OVER_FREE_LIMIT` (M27); `SHARING_FROZEN` (M24), `CHAT_READ_ONLY` (M25); `AI_FREE_SCOPE` (M32), `AI_EDITORS_WITH_PLUS_ONLY` (M33), `AI_TRIP_REQUIRED` (M67), `ALREADY_AI_TRIP` (M43; the UI hides it); `NOT_TRIP_OWNER`, `OWNER_CANNOT_LEAVE`, `COPY_NOT_ALLOWED`, `PARTNER_CANNOT_BUY_PLUS` (M43; the UI hides these actions).
- **404:** `TRIP_NOT_FOUND` (M20 opening, M21 while editing); `CHECKOUT_SESSION_NOT_FOUND` (the success page goes to `/billing`, no message); `INVITEE_NOT_FOUND` (M13); `GEOCODE_NO_RESULTS` (M38); `FOLDER_NOT_FOUND` (M75).
- **409:** `ALREADY_MEMBER` (M14), `MEMBER_LIMIT` (M15), `INVITEE_UNVERIFIED` (M16), `INVITEE_PARTNER` (M17); `TRIP_VERSION_CONFLICT` (M23a); `ALREADY_PLUS`; `NO_BILLING_ACCOUNT` (M43; the UI hides the action); `ALREADY_VERIFIED`; `CITY_FULL` (part 1 §6.8, by `details.nextFreeAt`); `FOLDER_NAME_TAKEN` (M73b); `TRIP_ENDED` (alerts switch on an ended trip: reload, M90).
- **429:** `RATE_LIMITED` (M3 on search, generic elsewhere); `DAILY_SEARCH_LIMIT` (M1, + M2 for unverified); `AI_DAILY_LIMIT` (M32a/M32b); `AI_RATE_LIMITED` (M65, `ai` burst); `CHAT_RATE_LIMITED` (M62, `chatSend` burst, Socket.IO ack only).
- **502/504:** `ATTRACTIONS_UPSTREAM`, `GEOCODE_UPSTREAM`, `UPSTREAM_TIMEOUT`, `UPSTREAM_UNAVAILABLE` → M35 on attractions, M37 on geocoding.
- **503:** `AI_BUDGET_EXHAUSTED` (M34), `AI_UNAVAILABLE` (M34a), `OPENTRIPMAP_BUDGET_EXHAUSTED` (M35a), `GEOCODE_BUDGET_EXHAUSTED` (M37a), `EMAIL_BUDGET_EXHAUSTED` (M41), `EMAIL_UNAVAILABLE` (Brevo refused), `PAYMENTS_UNAVAILABLE` (M42).
- **500:** `INTERNAL` → M43; `ACCOUNT_DELETION_INCOMPLETE` (account deletion stopped after `deletingAt` was set: the user stays locked out, the rest is finished by hand with `scripts/finish-deletions.js`) → the account settings spec's "closed, but not fully removed" text.

A client test checks that every code the server can raise has a text in `messages.js`.

---

## 22. Environment variables

**Required** ones are checked at startup and the server exits without them (as today). **Lazy** ones are checked when their feature first runs, like `OPENTRIPMAP_API_KEY` today. `.env.example` lists all of them with placeholders, and the startup check rejects placeholders.

**Server** (`server/.env`, Render):

| Variable                                         | Check    | Notes                                                                                     |
| ------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- |
| `NODE_ENV`, `PORT`, `JWT_EXPIRES_IN`             | optional | Unchanged                                                                                 |
| `MONGODB_URI`, `JWT_SECRET`                      | required | Unchanged; a separate database name in development                          |
| `CLIENT_ORIGIN`                                  | required | The one client address: CORS, and every link sent to users (email links, Stripe redirects) |
| `SEARCH_IP_HASH_KEY`                             | required | ≥ 32 chars (D6); also keys the rate-limit IP hashes. Changing it resets that day's guest counts and open windows |
| `OPENTRIPMAP_API_KEY`                            | lazy     | Unchanged                                                                                 |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | lazy     | Verified Brevo sender; name defaults to `Wandr`. No key → `NOT_CONFIGURED`                |
| `STRIPE_SECRET_KEY`                              | lazy     | Must start with `sk_test_`; `sk_live_` / `rk_live_` refused at startup. `env.STRIPE_TEST_MODE` (the key starts with `sk_test_`) shows the test-card notice |
| `STRIPE_WEBHOOK_SECRET`                          | lazy     | CLI secret in development, Dashboard endpoint secret on Render                            |
| `STRIPE_PRICE_PLUS_MONTHLY`, `STRIPE_PRICE_PLUS_YEARLY`, `STRIPE_PRICE_PLACEMENT` | lazy | Test-mode price IDs                                          |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                 | lazy     | The exact Gemini 3.5 Flash Lite model ID (C21)                                            |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | lazy | One pair per environment (`npx web-push generate-vapid-keys`). Without the public key `GET /push/key` answers 503 `PUSH_UNAVAILABLE`; without either, the alert job sends no push and falls back to the digest email. The VAPID subject is the first `https://` origin in `CLIENT_ORIGIN` (no published contact email, D5), so it has no variable of its own; without one (local development) push is off |
| `JOBS_TOKEN`                                     | lazy     | ≥ 32 chars; unset → job routes 404                                                        |

**Client** (Vercel): only `VITE_API_BASE_URL`, unchanged. The Socket.IO origin derives from it; the VAPID public key comes from `GET /api/push/key`; Stripe URLs come from the server.

**GitHub Actions:** secret `JOBS_TOKEN` (same as Render), variable `API_BASE_URL` (Render origin with `/api`).

**Tests:** `testApp.js` sets test values for every required and lazy variable (a fake `sk_test_` key, a test webhook secret). The fetch guard covers Brevo, Gemini and Stripe. web-push uses Node's `https`, so it's wrapped in `services/pushProvider.js` and mocked explicitly (DoD).

---

## 23. New dependencies (approved 2026-12-02)

| Package            | Package          | Why                                                                     | Why not existing code or something smaller                     |
| ------------------ | ---------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| `stripe`           | server           | Webhook signatures, Checkout, Customer Portal, refunds                  | A hand-written signature check and client is risky for money   |
| `socket.io`        | server           | Real-time chat (brief 3.14)                                             | Plain `ws` needs rooms, reconnection and fallbacks by hand     |
| `socket.io-client` | client           | The browser side of the same protocol                                   | —                                                              |
| `web-push`         | server           | VAPID signing and payload encryption (RFC 8291) for alerts              | Too much cryptography to write by hand                         |
| `vite-plugin-pwa`  | client (dev)     | Web app manifest + service worker (Workbox) for the installable PWA (brief 3.7) and push | A hand-written service worker must also keep a precache list in sync with every Vite build |

| `workbox-precaching`, `workbox-routing` | client (dev) | Imported by `client/src/sw.js`: precache with revisions, old-cache cleanup, the SPA navigation fallback (added 2026-12-17, PWA spec) | Already installed by `vite-plugin-pwa` through `workbox-build`; a hand-written precache must track revisions itself |

`vite-plugin-pwa` uses the `injectManifest` strategy: our own `client/src/sw.js` handles `push` and `notificationclick`, and the plugin injects the precache list. API calls are never cached by the service worker (they carry the JWT and live limits). Offline copies of trips are written by the app itself to IndexedDB, per user, and deleted on logout (decision 0007).

---

## 24. Risks

1. **More MongoDB round trips per request** (rate-limit store, counters, cache, access lookup): roughly 20–60 ms on Atlas M0. NFR-P2 (cached search < 1 s) still has room.
2. **Atlas M0:** 512 MB, shared CPU, a connection cap. One instance with Mongoose's default pool is fine; TTL deletion lags, so reads filter on `expiresAt`.
3. **Shared outbound IPs.** Geocoding from Render and the runner's forecasts (Azure IPs) can hit Open-Meteo's per-IP limit because others share those IPs. The cache softens geocoding; alerts skip a failed day.
4. **Webhook middleware order.** If `express.json()` ever runs before the webhook, every signature check fails. A test sends a signed event through the real app.
5. **Stripe Dashboard settings** live in the Dashboard, not in code; check them in every new Stripe account (deployment checklist): failed payments → *Cancel the subscription* (§17.2; forget it and Plus silently never ends after failed payments); the Customer Portal (card update, invoices, cancel at period end only, resume, no plan switching) with its login link on; Checkout's "limit customers to one subscription" (needs that login link); the webhook endpoint on Render with its secret in `STRIPE_WEBHOOK_SECRET`.
6. **Counter drift** (`ownedTrips`): a crash between reservation and insert leaves a counter one too high. The migration script recounts.
7. **Socket.IO on Render free:** every deploy or restart drops all connections; the client reconnects and fetches missed messages.
8. **Invite enumeration (UC-2 E2, M13):** a Plus owner can learn whether an email has an account. Accepted by the use case; the `trips` limiter caps it.
9. **Public link tokens are stored in plain text** so the owner can copy the link again; database read access would open shared trips (read-only data).
10. **Checkout hold:** a city can look full for up to 30 minutes while nobody has paid yet (accepted 2026-12-02).
11. **Gemini free tier in the EEA** (known limitation, D1, NFR-G10).
12. **Inflated search counts:** anyone can send fake searches for a city to raise its numbers in Partner reports. Each one counts against the sender's own daily limit (30 a day per guest IP), so a large boost needs many IPs or accounts. Reports show counts, not names, from the logs (§9.2), so no junk text can reach them.
13. **Scheduled jobs stop after 60 days without commits** (§20); visible in the admin panel's "last job run".
