# Installable app (PWA)

**Status:** done.
**Priority:** Medium
**Risk level:** light (no money, no plan changes; it does put a user's trip details and a push subscription on a device, so logout and shared devices need care)
**Uses shared modules:** PLANS (`LIMITS.offlineTrips`; the user's plan from `/me`); `can()` (every offline copy is refreshed and every write is sent through the normal trip routes, which apply `can()` again; a stored `access` object only disables buttons). Not quotaService: nothing here calls a provider with a quota, and web push is outside it (architecture §4). Not emailService (the alert email fallback belongs to forecast alerts). Not the Stripe webhook.

**Not built yet, not built here:** forecast alerts. Criteria marked **[once Alerts]** apply when that module exists; this feature builds the push plumbing they will use (P12).

## 1. Goal

Travellers use Wandr on the go: on a train, abroad on roaming, in a museum basement. Today the app is a browser tab that shows nothing without a connection. The PWA lets them install Wandr on the home screen, open it full-screen, read and edit the trips they planned with no signal, and (once alerts exist) get forecast alerts as phone notifications.

For the business: forecast alerts are a Plus benefit, and push is the channel that makes them feel instant (email is limited to 1 a day and is the tightest budget, architecture §5). An installed app also brings users back without a search engine.

## 2. Use cases

- Brief §3.7 Downloadable app; brief §3.12 Forecast alerts (push is their main channel).
- NFR-D3 (installs on Android Chrome, iOS Safari "Add to Home Screen", desktop Chrome and Edge; iOS push only in the installed app), NFR-D4 (map needs a connection, M39; saved trips and the app shell open offline).
- Architecture §1.2 "Install the app (PWA)": every account type. §4 Web push and OpenStreetMap tiles (never cached). §23: `vite-plugin-pwa` with `injectManifest`; the service worker never caches API calls.
- UC-4 (trip page) for what an offline trip page shows.

**Who gets what**

| Account type | Install | Offline copies of trips | Push prompt |
| ------------ | ------- | ----------------------- | ----------- |
| Guest | ✓ | — (no trips; the trip draft already lives on the device) | — |
| Unverified | ✓ | — | — |
| Free (incl. after a downgrade) | ✓ | ✓ owned and shared trips they open | — (no alerts) |
| Plus | ✓ | ✓ | **[once Alerts]** ✓ when they turn on alerts for an owned trip |
| Partner | ✓ | — (no trips) | — |
| Admin | as own plan | as own plan | as own plan |

**Decisions (agreed 2026-12-17)**

| # | Decision |
| - | -------- |
| P1 | **Offline trips = the trips the user opened recently.** The app keeps a copy of each trip page the user opens while online. The copy is kept by the app (IndexedDB), not by the service worker, so architecture §23 ("API calls are never cached by the service worker") stays true. |
| P2 | **A copy holds trip details only:** title, dates, destination, notes, the attractions in order, the member names and roles, the user's own role and access flags at that moment. **No chat messages, no AI conversation, no member emails, no share link, no ratings.** Offline the Chat and Assistant tabs show "You're offline.", rating averages are hidden and **Rate** shows M71, the forecast shows M36 and the map M39. |
| P3 | **Push permission is asked only when a Plus owner turns on forecast alerts for a trip.** Nobody else is ever asked. **[once Alerts]** |
| P4 | **A new version shows a "Reload" prompt.** It never reloads by itself, and it waits while a trip has unsaved edits. |
| P5 | Up to **10 trips** are kept per device (`LIMITS.offlineTrips`), the least recently opened is dropped first. |
| P6 | **Logout deletes every offline copy, the stored account details and this device's push subscription.** So does a 401 (expired or revoked token), account deletion, and logging in as another account. |
| P7 | **No automatic install banner.** An **Install app** item in the account menu (and on `/account`) appears only when the browser can install and the app isn't installed yet. On iOS Safari it opens short "Add to Home Screen" instructions. |
| P8 | A notification shows the **trip title** as its title and the alert text as its body (it can appear on a lock screen). **[once Alerts]** |
| P9 | **My Trips offline** shows the list as it was last loaded; trips without a copy are shown dimmed and can't be opened. |
| P10 | **Offline the app remembers only a minimal account:** user ID, display name, verified flag and the plan from `/me` (`key`, `limits`, `fixed`: numbers from PLANS, nothing personal). No email, no billing, no usage. It is deleted with the copies (P6). This keeps a logged-in user logged in offline. |
| P11 | **Edit works on a trip opened offline.** **Save changes** shows M49a until the connection is back; the changes stay in the open page only. Closing the page asks first (M48a / the browser's leave-page prompt); closing anyway loses them. No offline queue. |
| P12 | **Push is plumbing only in this feature:** the server's subscription routes and the service worker's notification handling. The explainer, M84, M85 and the alerts switch come with forecast alerts. |

## 3. Acceptance criteria

**Install**

- [ ] The app has a manifest (name "Wandr", icons incl. a maskable icon, theme colour, `display: standalone`, start URL `/`), so it passes the browser's installability check on Android Chrome, desktop Chrome and Edge.
- [ ] When the browser offers installation and Wandr isn't installed, then the account menu and `/account` show **Install app**; selecting it opens the browser's install dialog. Guests see it in the menu too.
- [ ] When the user installs or dismisses the browser dialog, then nothing else nags them (P7). After installing, **Install app** disappears.
- [ ] On iOS Safari (no install dialog), **Install app** opens the instructions sheet (§5.2).
- [ ] When the app is opened from the home screen, then it opens full-screen at `/` (logged in if the token is still valid) with no browser address bar.
- [ ] When Wandr runs as the installed app, then **Install app** is hidden.

**App shell and offline**

- [ ] When the device is offline and the user opens Wandr (installed or in a browser that loaded it before), then the app shell loads: header, navigation, Home, My Trips and cached trip pages, with the user still logged in (P10).
- [ ] When the device goes offline, then a banner M81 appears at the top of every page; when the connection is back, the banner disappears and the current page reloads its data.
- [ ] When a logged-in user opens a trip page while online, then a copy of it is kept on the device (P1, P2).
- [ ] When the user opens that trip offline, then the copy is shown with the line "Saved on this device [date, time]". Actions that need the server (Share, Delete, Leave, Plan with AI, send a chat or AI message, Move to folder, Compare, Add attractions) are disabled with "You're offline."; **Rate** shows M71.
- [ ] Offline, **Edit** opens the editor on the copy; **Save changes** shows M49a and keeps the changes in the page. Back online, **Save changes** sends them with the copy's `version`; if the trip changed meanwhile, M23a and **Reload** as today (P11).
- [ ] Offline, the forecast area shows M36 and the map area shows M39. No forecast and no map tile is ever stored.
- [ ] When the user opens a trip that has no copy while offline, then the page shows M82.
- [ ] When the 11th trip is opened, then the least recently opened copy is deleted (P5).
- [ ] When the device is back online and the trip page loads, then the copy is replaced by the fresh trip; if the server answers 404 (trip deleted or access lost), the copy is deleted and M21 is shown, as today.
- [ ] Offline, My Trips shows the last loaded list with the line "Saved on this device [date, time]"; trips without a copy are dimmed with the hint M82a (P9).
- [ ] Search, login, register, Plus checkout, billing and the public link page need a connection: offline they show "Connection failed. Check your internet and try again." (architecture §6.10) or "You're offline." on upgrade buttons (§6.13).
- [ ] Opening, refreshing or deleting an offline copy never counts as a search, an AI message or any budget use (architecture §3.4: opening a saved trip never counts).

**Logout and shared devices (P6)**

- [ ] When the user logs out, then every offline copy, the cached My Trips list and the stored account are deleted from the device, and this device's push subscription is cancelled.
- [ ] When the server answers 401 (expired or revoked token, password changed elsewhere), then the same happens before the login page shows.
- [ ] When a different account logs in on the device, then no copy of the previous account is visible.
- [ ] When logout happens offline, then everything is deleted at once and the device cancels its push subscription itself; the server drops it the next time a push to it fails (architecture §20.2). Until then no notification for an account that isn't logged in is shown on this device.

**Push plumbing (P12)**

- [ ] `GET /push/key` answers the VAPID public key; without VAPID settings it answers 503 `PUSH_UNAVAILABLE` and nothing else breaks.
- [ ] `POST /push/subscriptions` saves the caller's device subscription; a user has at most 5 (architecture §9.2), and a 6th replaces the oldest. The same device subscribing again doesn't add a second entry.
- [ ] `DELETE /push/subscriptions` removes only the caller's subscription for that device.
- [ ] When a notification is tapped, then the app opens (or focuses) `/trips/:id`; a user who isn't logged in goes to login and back; a user without access sees M20.
- [ ] A push for a user who isn't the one logged in on this device is not shown.

**Push prompt [once Alerts] (P3, P8)**

- [ ] When a Plus owner turns on forecast alerts for a trip and the browser hasn't been asked yet, then Wandr first shows its own explainer (§5.3) and, on **Allow notifications**, the browser's permission prompt.
- [ ] When the user allows, then the device's subscription is saved (`POST /push/subscriptions`) and alerts are on.
- [ ] When the user declines (Wandr's explainer or the browser's), then alerts still turn on and arrive by email (at most 1 a day); the switch shows M84.
- [ ] When notifications are blocked in the browser, then the explainer is not shown again; the switch shows M84 with how to unblock.
- [ ] On iOS in Safari (not installed), the explainer is replaced by M85 with **How to install**; alerts still turn on by email.
- [ ] When a notification arrives, then its title is the trip title and its body is the alert text (architecture §6.7 "Forecast update: …").
- [ ] Free, unverified, guest and Partner users are never asked for permission.

**Updates (P4)**

- [ ] When a new version is deployed and the open app has loaded it in the background, then M83 shows with **Reload**.
- [ ] While the trip editor has unsaved changes, M83 waits; it shows once the changes are saved or discarded.
- [ ] **Reload** activates the new version and reloads the page. If the user ignores it, the new version is used the next time every Wandr tab or the app is closed and opened again.

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| Browser storage unavailable (private mode) or full | Offline copies silently off; everything works online. No error shown |
| The browser deletes Wandr's storage (iOS after weeks without use) | Copies are gone; offline pages show M82. Next online open keeps a new copy |
| Copy of a trip the user was removed from, or that was deleted | Shown offline until the next online load; then deleted, M21 / M22 as today |
| Copy shows the user as editor, owner downgraded meanwhile | Offline the copy's flags decide which buttons show; saving online gets the server's answer (the three 403s → read-only reload, M26) |
| Own downgrade (Plus → Free) | Copies stay. Alerts stop (architecture §2.2), so no push arrives; subscriptions are kept, so alerts work again on upgrade without a new prompt |
| Upgrade while offline | Not possible (Checkout needs a connection) |
| User edits offline | Editor opens on the copy; **Save changes** shows M49a; closing the page asks first (M48a); the changes are lost if they close anyway (P11) |
| Edited offline, trip changed by someone else meanwhile | Saving online → 409 → M23a with **Reload**, as today |
| **Add attractions** offline | Disabled with "You're offline." (it searches) |
| Chat or Assistant tab offline | "You're offline."; no history is stored (P2). A message typed before the connection dropped stays in the input. Chat shows "Reconnecting…" as today |
| Rating offline | Averages hidden; **Rate** shows M71 |
| Token expires while offline | Copies stay visible (they belong to this user); the first online request gets 401 → P6 cleanup and login |
| Logout offline | P6: copies deleted at once, the device cancels its push subscription; notifications for an account that is no longer logged in are not shown |
| Trip draft of a guest | Unchanged: kept in `localStorage`, opens from Home offline via `DraftBanner`; **Continue** needs a connection for the search |
| Push to a device whose subscription expired (404/410) | The server removes that subscription (architecture §20.2); next time alerts are turned on, the device subscribes again |
| Notification for a trip that was deleted | Tap → M21 |
| Same user, two browsers on one computer | Two subscriptions (both count towards 5) |
| Update deployed while the app is offline | M83 appears the next time the app is online and has fetched the new version |
| Two Wandr tabs open, **Reload** in one | Both switch to the new version on reload; the other tab shows M83 too |
| Partner or admin installs | Works; no trips, no copies, no push prompt |
| Mobile (≤ 375 px) | Offline banner one line, doesn't cover the header; install instructions sheet is a bottom sheet; buttons ≥ 44 px |
| Global budgets used up (OpenTripMap, geocoding, Gemini, email) | No effect on install, offline copies or push |
| Search limit reached | No effect: offline copies never search |

## 5. Interface and copy

### 5.1 Offline

- Banner on every page while offline (M81). On a trip page and My Trips, under the title: "Saved on this device [date, time]" ([date, time] in the device's time zone, en-US like the chat: "Dec 16, 6:40 PM").
- Disabled actions show the hint "You're offline." (architecture §6.13).
- Trip without a copy: M82 with **Go to my trips**.

### 5.2 Install

- Account menu item and `/account` button: **Install app**.
- iOS instructions sheet, title **Install Wandr**: "1. Tap the Share button in Safari. 2. Choose Add to Home Screen. 3. Tap Add." — **Close**.

### 5.3 Push permission (alerts switch) [once Alerts]

- Explainer dialog, title **Get forecast alerts on this device?** — text: "We'll send a notification when the forecast for this trip changes a lot. You can turn it off anytime." — **Allow notifications** / **Not now**.
- After **Not now** or a browser decline: alerts are on, the switch shows M84.

### 5.4 Messages

Reused word for word: M20, M21, M22, M23a, M36, M39, M48a, M49a, M71, "You're offline.", "Connection failed. Check your internet and try again.", "Reconnecting…".

New in architecture §6.20 (this feature):

| ID | When | Text |
| -- | ---- | ---- |
| M81 | Offline banner | You're offline. You can still open trips you've viewed on this device. |
| M82 | Trip without an offline copy — **Go to my trips** | This trip isn't saved on this device. Open it once while you're online to read it offline. |
| M82a | My Trips offline, dimmed card hint | Not saved on this device |
| M83 | New version — **Reload** | A new version of Wandr is available. |
| — | Labels | **Install app** · **Install Wandr** · Saved on this device [date, time] · **Reload** · **Go to my trips** · **Close** |
| — | iOS steps | 1. Tap the Share button in Safari. 2. Choose Add to Home Screen. 3. Tap Add. |
| — | Manifest | Name "Wandr", short name "Wandr" |

**[once Alerts]**, added to architecture §6 by the forecast alerts feature:

| ID | When | Text |
| -- | ---- | ---- |
| M84 | Alerts switch, notifications declined or blocked | Notifications are off on this device, so we'll email you (at most once a day). To get notifications, allow them for Wandr in your browser settings. |
| M85 | Alerts switch, iOS Safari not installed — **How to install** | To get notifications on iPhone or iPad, install Wandr first. Until then, we'll email you (at most once a day). |
| — | Labels | **Allow notifications** · **Not now** · **How to install** |
| — | Explainer | Get forecast alerts on this device? · We'll send a notification when the forecast for this trip changes a lot. You can turn it off anytime. |

"Once a day" comes from `LIMITS.alertEmailsPerDay` through `/me`, never hard-coded.

### 5.5 Privacy page (agreed 2026-12-17)

- "Cookies and device storage": "…your login token, an unsaved trip draft if you aren't logged in, and the app's offline cache: the app itself, and copies of up to 10 trips you've opened, so you can read them without a connection. Logging out deletes these copies."
- "How long we keep it", new item: "Trips saved on your device: until you log out, or until your browser clears them."

## 6. Out of scope (what we are NOT doing now)

- A queue that sends offline changes later (background sync); offline chatting, rating, sharing or anything else that writes, except editing in the open page (P11).
- Offline chat and AI history (P2), offline ratings.
- Offline search, offline map tiles (OSM tile policy), offline forecast.
- Offline public link pages; offline copies for guests other than the existing trip draft.
- Choosing which trips to keep offline ("Download for offline"), or more than 10.
- Sending pushes and the alerts switch (forecast alerts feature); push for anything other than forecast alerts.
- An automatic install banner or install reminders (P7).
- App store listings (TWA, Capacitor), app shortcuts, share target, badges on the app icon.
- Notification settings per category or quiet hours.

## 7. Technical plan

Checked against the code on 2026-12-17: Vite 5.4 (vite-plugin-pwa 2.0 supports Vite 3–8), no service worker or manifest yet, `client/public` has only SVGs, `hooks/useOnline` already exists and is used by billing, folders, sharing and the assistant, `TripEditor` already shows M49a when `navigator.onLine` is false and blocks leaving with M48a / `beforeunload`, `SharedTripPage` already shows M39 offline, the User model has no `pushSubscriptions`, there are no `/push` routes, M80 is the last message, and the axios 401 interceptor only clears the token.

**Server (`feature/pwa`, merges first)**

- **Model:** `User.pushSubscriptions [{ endpoint, p256dh, auth, createdAt }]` (architecture §9.2), never sent by `publicUser.js`; `toJSON` drops it. No new index (looked up through the user, never by endpoint).
- **Service:** `services/pushService.js` is the only place that touches `pushSubscriptions` (guard test, like the other model guards). `subscribe(userId, sub)`: one update with a pipeline that removes the same `endpoint`, appends the new one and keeps the last `LIMITS.pushSubscriptionsPerUser` (5): one atomic write (rule 5). `unsubscribe(userId, endpoint)`: `$pull` scoped to the caller. Sending (`web-push`, `services/pushProvider.js`, 404/410 cleanup) comes with forecast alerts, which will use it.
- **Routes:** `routes/push.routes.js`: `GET /push/key` (public, `publicTripLimiter`; `{ key }`, or 503 `PUSH_UNAVAILABLE` when `VAPID_PUBLIC_KEY` is missing or not a P-256 key); `POST /push/subscriptions` and `DELETE /push/subscriptions` (`tripLimiter` → `verifyJWT`; validator: `endpoint` https URL ≤ 2,048 chars, `keys.p256dh` and `keys.auth` base64url, both bounded; POST answers 201 `{}`, DELETE 200 `{}` also for an unknown device). Any verified or unverified user may subscribe; who receives pushes stays a decision of the alerts job. `DELETE` is added to the CORS methods already; nothing new for CORS.
- **Config:** only `VAPID_PUBLIC_KEY` now, lazy in `config/env.js` (architecture §22), a test value in `testApp.js`; `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` come with sending. `LIMITS.pushSubscriptionsPerUser: 5`, `LIMITS.offlineTrips: 10` (the second added to `UI_LIMITS`, so it reaches `/me` `plan.fixed`).
- **Account deletion:** the user document goes, so the subscriptions go with it; nothing to add to `accountService`.
- No `web-push` yet (it signs and sends; nothing sends in this feature). No migration (the field defaults to empty); `npm run indexes` reports nothing new.

**Client (after the server is live)**

- **Dependencies:** `vite-plugin-pwa` (dev, approved in architecture §23). New: `workbox-precaching` and `workbox-routing` (dev; bundled into `sw.js`). Why: precaching with revision hashes, cleaning old caches and the SPA navigation fallback is what Workbox does; `vite-plugin-pwa` already installs them through `workbox-build`, so they add no new code to `node_modules`, but `sw.js` imports them and must declare them. Added to §23. No IndexedDB library: the store is a small wrapper (below).
- **Build:** `vite.config.js` gets `VitePWA({ strategies: 'injectManifest', srcDir: 'src', filename: 'sw.js', registerType: 'prompt', injectRegister: false, manifest: {…}, injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] }, devOptions: { enabled: false } })`. Lazy chunks (Compare, Assistant) and the self-hosted fonts are in the precache list.
- **Service worker `src/sw.js`:** `precacheAndRoute(self.__WB_MANIFEST)`, `cleanupOutdatedCaches()`, a `NavigationRoute` to `index.html` with a denylist for `/api/` and `/socket.io/` (same-origin in dev and preview). Nothing else is routed, so API calls (Render in production, `/api` in dev), Open-Meteo and the OSM tiles always go to the network and fail offline instead of serving stale data. `message` `SKIP_WAITING` for **Reload**. `push`: reads `{ userId, tripId, title, body }`, shows the notification only when `userId` matches the session stored by the app (P6); `notificationclick`: focuses an open Wandr window and navigates it to `/trips/:id`, else opens one. The routing decision is a pure `lib/swRoutes.js#isAppNavigation(url)`, unit-tested.
- **Manifest and icons:** name and short name "Wandr", `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, `theme_color` navy-900 and `background_color` cream from the Tailwind palette. PNGs generated once from `public/favicon.svg` with the installed Playwright (scratch script, not committed): `pwa-192.png`, `pwa-512.png`, `pwa-maskable-512.png` (safe-zone padding), `apple-touch-icon.png` (180). `index.html` gets `theme-color`, `apple-touch-icon` and `apple-mobile-web-app-capable`.
- **Vercel:** `vercel.json` adds `Cache-Control: no-cache` for `/sw.js` and `/manifest.webmanifest`, so a deploy is seen at once. Static files are served before the SPA rewrite, so no change there.
- **Offline store:** `lib/offlineDb.js` (IndexedDB, one database `wandr`, stores `session`, `trips`, `lists`; every call in try/catch → storage off, never an error, §4) and pure `lib/offlineTrips.js` over a storage interface (unit-tested with an in-memory store, no `fake-indexeddb`):
  - `session`: `{ userId, user: { id, displayName, verified }, plan: { key, limits, fixed }, savedAt }` (P10). Written after every `/me`. Read by `AuthContext` when `/me` fails without a response (offline), so `ProtectedRoute` and the plan-gated UI work offline; never when `/me` answers.
  - `trips`: key `<userId>:<tripId>`, value `{ trip, savedAt, openedAt }`. `trip` is `tripCopy(trip)`: the `GET /trips/:id` view without `shareLink`, member `email`, `chat` and `ai` (P2). `keepTrip` replaces and then drops the least recently opened beyond `plan.fixed.offlineTrips`.
  - `lists`: key `<userId>:trips` (and `<userId>:folders` on Plus), the last My Trips answer with `savedAt`.
  - Every read is scoped to the session's `userId`; a key of another user is never returned, so an account switch can't show old data even before cleanup runs.
- **Loading through the store:** `api/trips.js#getTrip` and `listTrips` (and `api/folders.js#listFolders`) take an optional `{ userId }`: online answer → keep the copy, return it with `offline: false`; no response (network error) → return the copy with `offline: true, savedAt`, or throw a `NOT_SAVED_OFFLINE` error (→ M82 / M82a); 404 → delete the copy, rethrow (M21 as today). `useFetch` stays as it is.
- **Cleanup (P6):** one `lib/offlineCleanup.js#clearDevice()`: deletes the IndexedDB database, calls `pushManager.getSubscription()?.unsubscribe()`, and fires `DELETE /push/subscriptions` best-effort before the token is cleared when online. Called from `AuthContext#logout` (covers account deletion, the terms modal and reset password, which all call `logout`), the `auth:expired` listener (the 401 interceptor), and `login`/`register`/`setToken` when the new user ID differs from the stored session.
- **Offline UI:**
  - `components/layout/OfflineBanner` (M81) in `RootLayout`, from `useOnline`; on `online` it dispatches `app:online`, and `useFetch` users on the trip page and My Trips `refetch()`.
  - `TripPage`: "Saved on this device [date, time]" (`lib/dates.js` en-US formatter) when `offline`; Share, Delete, Leave, Plan with AI, Move to folder, Add attractions disabled with "You're offline."; Chat and Assistant tab bodies show "You're offline." while offline and no messages were loaded; rating summaries skipped, **Rate** → M71 (the ratings spec's **[once PWA]**); map M39 overlay offline (`TripMap` gets an `offline` prop, as `SharedTripPage` does today). **Edit** keeps working: `TripEditor` already has M49a and the leave-page guards (P11).
  - `DashboardPage`: the saved line, cards without a copy dimmed with M82a and not linked (copy ids read once per load); Compare, New folder and Move disabled offline.
  - **Install:** `hooks/useInstall` keeps `beforeinstallprompt`, hides on `appinstalled` and in `display-mode: standalone` / `navigator.standalone`; iOS Safari detection is a pure `lib/install.js#installMode(ua, standalone, hasPrompt)` → `prompt | ios | none`. `components/install/InstallButton` (menu item + `/account` button) and `InstallSheet` (`Dialog` `sheet`).
  - **Updates:** `components/layout/UpdatePrompt` uses `virtual:pwa-register` (`onNeedRefresh`, `updateSW(true)` on **Reload**) and shows M83 in a `Toast`-style bar unless `lib/unsavedEdits.js` says a trip has unsaved changes (`TripEditor` sets it from `isDirty`, clears it on unmount). The rule is pure: `shouldPromptUpdate({ needRefresh, dirty })`.
- **Push client:** cancelling is part of `lib/deviceCleanup.js#clearDevice`. Subscribing (`/push/key` → `pushManager.subscribe` → `POST /push/subscriptions`) is built with the alerts switch **[once Alerts]**, its only caller.

**Work other features left for this one**

- `trip-editing.md` **[once PWA]**: "Edit also works on a trip opened offline" (P11).
- `ratings.md` **[once PWA]**: **Save** and **Delete rating** show M71 instead of sending; averages already loaded stay visible online.
- `group-chat.md` **[once PWA]**: coming back to the installed app counts as a reconnect. Socket.IO notices the dropped connection by its ping timeout and reconnects, and `useChat` catches up; `useTripSocket` also gets a `visibilitychange` check that reconnects at once when the page becomes visible and the socket is down. Checked by hand in the installed app.
- `wandr-plus.md` **[once PWA]**: Checkout and the portal open from the installed app and return into it (`success_url` / `cancel_url` are in scope `/`), checked by hand on Android and iOS.
- `trip-sharing.md` §5.1 (left "with PWA" in its progress log): the "⋯" menu below `sm` on the trip page, holding Share and Delete trip for the owner and Leave trip for a collaborator (today the header buttons wrap). Uses `components/ui/Menu` like the trip card; offline its server actions are disabled with "You're offline.".
- Audit §8 Group 5 "With the PWA: code splitting / React.lazy" (also `trip-editing.md` §6): the map (`TripMap`, Leaflet and its CSS) and the pages that aren't the first screen (search results, trip, account, Plus, billing, shared trip, privacy, password and verify pages) become lazy routes like `ComparePage`. The precache list holds every chunk, so lazy pages still open offline. Mark the audit item when it lands.
- Privacy page "Cookies and device storage" and "How long we keep it" (requirements NFR-G5): they say "the app's offline cache"; offline copies of trips and the stored account (P2, P10) are new device storage, kept until logout. Wording agreed in §5.5.
- Waiting **[once Alerts]** in this spec: the explainer, M84, M85, sending pushes, P3, P8.

**Docs in the same branch**

- Architecture: §6.20 with M81–M83 and the labels (with `messages.js` in the same commit); §3.2 rows "Trips saved on a device" (10) and "Push subscriptions" (5, already §9.2); §23 `workbox-precaching` / `workbox-routing` and how trip copies are kept by the app (decision 0007); route list in §8.3 unchanged (already there).
- Decision 0007 "Offline copies in IndexedDB": what is stored (P2, P10), what never is (emails, links, chat, AI, tokens other than the existing JWT), per-user keys, deleted on logout / 401 / account switch; updates 0006's "nothing else sensitive goes into browser storage" with this exception.
- Project notes: one line each for the service worker, the offline store and cleanup.
- Progress logs of the four specs above.

## 8. How to test

**Automated:**

- Server: `POST /push/subscriptions` keeps at most 5 per user, replacing the oldest; the same endpoint twice keeps one; two users with the same endpoint don't touch each other; `DELETE` removes only the caller's; validation (bad URL, missing keys); `GET /push/key` with and without VAPID vars; `/me` and login never send `pushSubscriptions`; model guard for `pushService`.
- Client unit: `offlineTrips` (keep, replace, drop least recent at 11, per-user isolation, 404 deletes, `tripCopy` drops emails, link, chat and AI); `clearDevice` called from logout / `auth:expired` / account switch; `shouldPromptUpdate` held while dirty; `installMode` for Android, desktop, iOS Safari, iOS installed; `isAppNavigation` never matches `/api/*` or `/socket.io/*`.
- Messages: M81–M83 match architecture §6.20 word for word (parity test).

**Manual:**

1. Lighthouse installability check on the live site; install on Android Chrome, desktop Chrome and Edge; "Add to Home Screen" on iOS. Opens full-screen.
2. Open 3 trips online (one shared), go offline in DevTools: still logged in; My Trips, the 3 trips readable; Chat and Assistant "You're offline."; weather M36, map M39; buttons disabled; an unopened trip shows M82; `/api/*` requests fail (not served from the cache).
3. Offline, Edit a trip: Save shows M49a; closing the tab asks first; back online, Save works; edited meanwhile elsewhere → M23a.
4. Open 11 trips: the first one is no longer available offline.
5. Remove yourself from a shared trip in another browser, come back online on the trip → M21 and the copy is gone.
6. Log out offline and online; log in as another user: nothing of the first account shows offline (DevTools → Application → IndexedDB is empty after logout).
7. DevTools → Application → Push with a payload for the logged-in user and another user: only the first shows; tap opens the trip.
8. Deploy a new build while editing a trip: no prompt until saved; then M83 → **Reload**.
9. 375 px: offline banner, install sheet readable; buttons ≥ 44 px.

## 9. Progress log

- 2026-12-17: spec drafted.
- 2026-12-17 server: `User.pushSubscriptions` (dropped by `toJSON`, never in `publicUser`), `services/pushService.js` (one pipeline update: same device replaced, newest 5 kept; guard test), `routes/push.routes.js` (`GET /push/key`, `POST/DELETE /push/subscriptions`), `LIMITS.offlineTrips` (in `/me` `plan.fixed`) and `LIMITS.pushSubscriptionsPerUser`, `VAPID_PUBLIC_KEY` in `.env.example`. Architecture §3.2, §10 LIMITS, §21 `PUSH_UNAVAILABLE`, §22 updated. No new index, no migration. Next: client, after the server is live.
- 2026-12-17 client: `vite-plugin-pwa` (`injectManifest`, `registerType: 'prompt'`) with `src/sw.js` (precache, navigation fallback that skips `/api` and `/socket.io`, `SKIP_WAITING`, `push` shown only for the logged-in account, `notificationclick`); manifest and icons generated from the favicon; `vercel.json` no-cache for `/sw.js` and the manifest. Offline store: `lib/offlineStore.js` (pure, tested) over `lib/offlineDb.js` (IndexedDB, failures turn copies off), loaders in `api/offline.js` (`loadTrip`, `loadTrips`, `loadFolders`; a trip without a copy throws `NotSavedOffline` → M82). `AuthContext` keeps the minimal account after every `/me` and uses it when `/me` gets no answer and the token's `sub` matches; `lib/deviceCleanup.js#clearDevice` on logout (tells the server first while online), `auth:expired` and another account's `/me`. UI: `OfflineBanner` (M81), `UpdatePrompt` (M83, held by `lib/unsavedEdits.js` while `TripEditor` is dirty), `InstallButton` (navbar and `/account`; iOS steps sheet), trip page copy view (saved line, server actions disabled, Chat/Assistant "You're offline.", no rating averages), My Trips offline list with dimmed cards (M82a), `TripMap` M39 offline, ratings M71, Add attractions disabled offline, mobile "⋯" menu, lazy routes and Leaflet loaded with the map, socket reconnect on `visibilitychange`. Decision 0007; 0001 (workbox-build's glob/minimatch, build-time only), 0006 and architecture §23 updated. 330 client tests.
- 2026-12-17 client: back online, `useFetch` runs a failed request again (window `online`), so the forecast, search results, rating summaries and comparison reload without a click, as the trip page and My Trips already did. Checked on the production build: offline, a page never opened before (My Trips) still loads its code from the service worker; with no list saved it shows the existing "Couldn't load your trips" and loads by itself once online. In `npm run dev` there is no service worker, so offline navigation to a page not loaded yet fails there only.
- 2026-12-17: the **[once Alerts]** criteria are built by `feature/forecast-alerts`: the explainer (**Allow notifications** / **Not now**) before the browser's prompt, only when a Plus owner turns on alerts and the browser hasn't been asked; subscribing (`/push/key` → `pushManager.subscribe` → `POST /push/subscriptions`, sent again on every turn on); M84 when declined, blocked or unavailable, M85 with **How to install** on iOS Safari; sending pushes (`web-push` behind `pushProvider`, 404/410 deletes the device). Nothing is waiting any more.
