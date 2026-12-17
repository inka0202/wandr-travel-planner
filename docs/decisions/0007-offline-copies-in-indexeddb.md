# 0007. Offline copies of trips live in IndexedDB, kept by the app

- **Status:** accepted
- **Date:** 2026-12-17
- **Context:** PWA spec (`docs/features/pwa.md`) P1, P2, P6, P10; architecture §23; decision 0006
  ("nothing else sensitive goes into browser storage"); requirements NFR-D4, NFR-G5

## Why

The installed app must open saved trips without a connection (NFR-D4). That needs trip data on
the device. Two places could hold it: the service worker's cache of API responses, or storage the
app writes itself. Architecture §23 says the service worker never caches API calls: they carry
the JWT, and answers like limits and permissions go stale. Decision 0006 also said nothing else
sensitive goes into browser storage, so storing trips needs its own decision.

## Decision

- **The app keeps the copies itself, in IndexedDB** (`client/src/lib/offlineDb.js`, database
  `wandr`). The service worker caches only the app's own build files; every API request goes to
  the network, and offline it fails instead of being answered from a cache.
- **What is stored** (`client/src/lib/offlineStore.js`):
  - up to `LIMITS.offlineTrips` (10) trip pages the user opened, the least recently opened
    dropped first: title, dates, destination, notes, attractions in order, member names and
    roles, the user's role and access flags at that moment;
  - the last My Trips list (and folder list on Plus), with the time it was loaded;
  - a minimal account: user ID, display name, verified flag, account type, and the plan from
    `/me` (`key`, `limits`, `fixed`: numbers from PLANS).
- **What is never stored:** emails (the owner's member list has them; the copy drops them), the
  public link token, chat messages, AI conversations, ratings, usage, billing, Stripe data, and
  any token other than the JWT that decision 0006 already keeps in `localStorage`.
- **Per user:** every key but the session carries the user ID, and every read is scoped to it.
  The stored account is used only when its user ID matches the `sub` of the token in this
  browser, so after an account switch nothing of the previous account is shown, even before
  the cleanup below has run.
- **Deleted together** (`client/src/lib/deviceCleanup.js#clearDevice`) on logout, on any 401,
  on account deletion (it logs out), and when another account's `/me` arrives. The same call
  cancels this device's push subscription.
- **Display only:** a copy disables buttons and shows the trip. Every write still goes to the
  server, which checks `can()` again; a copy's `access` decides nothing on the server.

## Options considered

| Option | Why not (or why) |
| ------ | ---------------- |
| **App-written IndexedDB copies, per user** | **Chosen.** The app decides exactly which fields leave the server, can drop emails and the link, and can delete everything on logout. The service worker can read the session to drop pushes for another account. |
| Service worker caching `GET /trips/:id` | Stores the whole answer (owner's member emails, link token) keyed by URL, not by user; logout would have to find and purge it; breaks the §23 rule. |
| `localStorage` | Synchronous and small (about 5 MB), and the service worker can't read it. |
| No offline trips | Fails NFR-D4 and the main reason for the installed app. |

## What we give up

- **Trip details sit on the device until logout.** Someone using the same unlocked device and
  browser profile can read them, as they could read the open page. The Privacy page lists this
  storage (NFR-G5).
- **An XSS bug could read the copies**, as it could read the JWT (decision 0006). The same
  protections apply: no `innerHTML`, no `eval`, no third-party scripts.
- **A copy can be out of date.** It shows "Saved on this device [date, time]", is replaced on the
  next online load, and is deleted when the server answers 404.

## Revisit when

- Offline writing (a queue that sends later) is planned: that needs its own decision.
- Anything else is to be stored offline, especially chat or AI history.
- Decision 0006 is revisited (one domain, httpOnly cookie): the offline session then needs
  another way to know which account is logged in.
