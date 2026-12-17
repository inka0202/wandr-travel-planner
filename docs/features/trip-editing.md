# Trip editing

**Status:** done
**Priority:** Protect (UC-4, core path UC-1 → UC-4)
**Risk level:** full
**Uses shared modules:** PLANS / quotaService / can()

## 1. Goal

**For the user:** a saved trip is a plan that keeps changing. People fix the dates, rename the
trip, add places they found later, drop the ones they lost interest in, and put the rest in the
order they'll visit them. In a shared trip, several editors do this together and nobody should
silently lose someone else's work.

**For the business:** editing is what makes a saved trip worth coming back to, and the other paid
features build on it: sharing with editors, the AI assistant's suggestions and forecast alerts. It
is also where the Free limit is felt after a downgrade (read-only trips, M27), which is a natural
upgrade moment.

## 2. Use cases

- **UC-4** "Edit a trip": Normal Course 1.0, Alternative Course 1.1 (delete), exceptions E1–E4.
- **Brief 3.3** Trip editing; **3.4** frozen sharing (editors can only view); **3.6** AI
  suggestions join the trip through a normal edit.
- **architecture.md** §1.2–§1.3 (roles), §2.2 (what freezes), §3.4 (search counting), §6
  (messages, including §6.10), §13 (`can()`), §14 (409), §15 (counters on delete), §18 (Socket.IO).
- **audit.md** §6 and §8 Group 5 (items this feature takes over, listed in §7).
- The guest draft through login (UC-1 1.1–1.2, E1) moved to its own spec,
  [trip-draft.md](trip-draft.md).

**Decisions (2026-12-14):**

| #   | Decision                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | The destination is **locked** after saving. "Add attractions" searches only around the trip's stored destination, so editing never calls geocoding.                                                            |
| E2  | When another member saves while the user is in edit mode (`trip:updated` with a newer `version`), a **warning banner appears at once**. The 409 (M23a) stays as the safety net.                                |
| E3  | "Add to trip" on an AI suggestion while the trip is in edit mode **adds to the unsaved draft**. Outside edit mode it saves at once with its own PATCH.                                                          |
| E4  | **Date rules are the existing ones** (`utils/tripDates.js`): at most 30 days (end ≤ start + 29), start at most 2 years ahead, start not in the past. Editing applies the past-start rule only when the start date changes (B14, architecture §8.4). |
| E5  | "Today" follows the existing rule: the client uses the user's local date, the server's bound is UTC-based, so the client is never looser than the server.                                                     |
| E6  | **Not built yet, not built here:** Socket.IO, the AI assistant, offline support (service worker) and Stripe. Criteria marked **[once Socket.IO]**, **[once AI]**, **[once PWA]** or **[once Stripe]** apply when that module exists; until then nothing in this feature may bypass it. |
| E7  | **Search counting** is built (`feature/search-limits`, decision 0004). "Add attractions" uses the same `/attractions` endpoint, so it is counted like any search, against the searching user. |
| E8  | Limits in user-facing text come from `/me` (`plan.fixed`), never written into the copy (rule 2).                                                                                                              |
| E9  | Reordering: **Move up** / **Move down** everywhere, plus native HTML5 drag and drop on desktop (mouse only). No drag-and-drop library.                                                                        |

## 3. Acceptance criteria

**Opening the trip and entering edit mode**

- [ ] When an owner or editor opens a trip and `can(edit)` allows it, then the trip page shows
      **"Edit"**.
- [ ] When a viewer opens a trip, then "Edit" is hidden and M23 is shown (UC-4 E1).
- [ ] When an editor opens a trip whose owner's Plus has ended, then "Edit" is hidden and M26 is
      shown (UC-4 E4).
- [ ] When the owner opens a trip outside the Free editable set (C4), then "Edit" is hidden, M27 is
      shown, and **"Delete trip"** stays available (UC-4 E4 3a–3b). **[once Stripe]** M27 comes
      with **"Upgrade to Wandr Plus"**.
- [ ] When a Free owner deletes an older trip, then the next-oldest trip in the same bucket is
      editable the next time it is opened (C4).
- [ ] Which of these the page shows comes from the server's answer to `GET /trips/:id` (the
      `access` field, §7), never from a rule copied into the client.
- [ ] When the user selects "Edit", then title, dates, notes and the attraction list become
      editable in place, with **"Save changes"** and **"Cancel"**.
- [ ] Opening the trip page or entering edit mode never calls `/attractions`, so it never counts
      as a search (architecture §3.4).
- [ ] The forecast area always shows a state: loading, the forecast, M36 on failure, M40 / M40a
      when there is no forecast for the dates. It is never left empty (audit: TripPage weather).

**Editing fields**

- [ ] Title: required, trimmed, at most `LIMITS.tripTitleMaxChars` (100).
- [ ] Notes: can be empty, at most `LIMITS.tripNotesMaxChars` (1,000). A counter appears from 90%
      of the limit. This is the first UI for notes (audit: notes endpoint without UI).
- [ ] Dates follow E4. The date picker's `min`/`max` and the server reject the same cases (parity
      test).
- [ ] The destination is shown but can't be edited (E1).

**Attractions**

- [ ] Removing an attraction takes it out of the draft at once. Nothing is stored until "Save
      changes".
- [ ] Reordering works with **"Move up"** / **"Move down"** everywhere, and by dragging the handle
      on desktop (E9). The saved order is the array order.
- [ ] **"Add attractions"** opens a search panel for the trip's destination and the **dates
      currently in the form** (disabled while the dates are invalid). It goes through
      `/attractions` with the trip's `placeId` when it has one (older trips: the location).
- [ ] That search counts against the **user's own** daily limit, once per place + dates + day. An
      editor uses their own limit, not the owner's. The panel shows the "[used]/[limit]" hint
      (used from the response's `usage.searchesToday`, limit from `/me` `plan.limits`) and M1 / M3
      when a limit is hit.
- [ ] An added attraction goes to the end of the draft. One already in the draft shows **"Added"**
      and can't be added twice (same `xid`). The server rejects a duplicate `xid` too (400).
- [ ] With `LIMITS.attractionsPerTrip` (50) attractions in the draft, adding is blocked with M46.
- [ ] **[once AI]** "Add to trip" on an AI suggestion in edit mode adds it to the draft (E3), with
      the same duplicate and 50-attraction rules.
- [ ] Map markers match the draft's numbering and aren't rebuilt while the user edits other fields
      (audit: markers re-created on every render).

**Saving and cancelling**

- [ ] "Save changes" sends the whole editable state with the loaded `version` (architecture §14).
      On success, edit mode closes, the saved trip shows and "Changes saved" appears.
- [ ] While saving, the button is disabled and shows "Saving…", so a double tap can't send two
      saves.
- [ ] With no changes, or with an invalid field, "Save changes" is disabled.
- [ ] "Cancel" with unsaved changes asks to confirm (M48). With no changes it just closes edit
      mode.
- [ ] Leaving the page with unsaved changes asks to confirm: Wandr's dialog (M48a) for a route
      change inside the app, the browser's standard prompt when closing or reloading the tab.
- [ ] **[once Socket.IO]** Members **not** in edit mode get the new version automatically on
      `trip:updated`.

**Concurrent changes**

- [ ] **[once Socket.IO]** When another member saves while the user is in edit mode, the M47
      banner appears at once with **"Reload"** (E2). The user can keep editing; the banner stays
      until they reload.
- [ ] Saving after someone else saved → 409 `TRIP_VERSION_CONFLICT` → nothing overwritten, M23a
      with **"Reload"** (UC-4 E3). Today this is the only protection, and it covers the one case
      that exists before sharing: the same user in two tabs.
- [ ] "Reload" asks to confirm when there are unsaved changes (M48), then loads the latest version
      and leaves edit mode.
- [ ] Membership, link, alert, folder and "seen" changes never cause a conflict (architecture §14).

**Losing access while editing**

- [ ] Save returns 404 `TRIP_NOT_FOUND` → M21 → My Trips (UC-4 E2).
- [ ] **[once Socket.IO]** `trip:deleted` while the trip is open (editing or not) → M21 → My
      Trips.
- [ ] Save returns 403 `TRIP_VIEWER_READ_ONLY` / `TRIP_FROZEN` / `TRIP_OVER_FREE_LIMIT` → M23 /
      M26 / M27, edit mode closes, the page reloads read-only. The message stays on the reloaded
      page, so the user knows why their changes weren't saved.

**Deleting the trip (UC-4 1.1)**

- [ ] Only the owner sees **"Delete trip"**. It is always available, also on a frozen or
      over-limit trip.
- [ ] One confirmation dialog (M50 / M50a, built on `ui/Dialog` with the `danger` variant), used
      from both the trip page and the My Trips card. No `window.confirm` and no second inline
      version (audit: delete flow implemented twice).
- [ ] Confirming deletes the trip and members' access through `tripService.remove` (later: its
      link, chat and AI conversation, in the same path); the owner's counter goes down in the
      trip's bucket (§15); the owner lands on My Trips with "Trip deleted".
- [ ] A failed delete shows M49 and keeps the trip, on both the trip page and the card (audit:
      silent delete errors).
- [ ] **[once Socket.IO]** Every member with the trip open sees M21.

**Permissions**

- [ ] Every edit and delete is checked on the server with `can(edit)` / `can(delete)`; the client
      only hides buttons.
- [ ] Denials are 403 or 404, never 401.

## 4. Edge cases and errors

| Case                                                         | What happens                                                                                                                                                                                                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Empty data:** no attractions                               | "No attractions yet."; saving with 0 attractions is allowed.                                                                                                                                                                                  |
| **Empty data:** notes cleared                                | Allowed; the notes block is hidden on the read-only page.                                                                                                                                                                                     |
| **Empty or whitespace-only title**                           | M44; "Save changes" disabled.                                                                                                                                                                                                                 |
| **Invalid dates**                                            | M45 / M45a / M45b / M45c under the date picker; saving blocked; server also returns 400 `VALIDATION_ERROR`.                                                                                                                                  |
| **Past trip, only notes changed**                            | Saves normally (B14).                                                                                                                                                                                                                         |
| **Dates moved more than 7 days ahead / into the past**       | Forecast area shows M40 / M40a after saving.                                                                                                                                                                                                  |
| **Dates changed with forecast alerts on**                    | **[once alerts]** Alerts follow the new dates from the next daily run; new days get a baseline first, so a date change alone sends no alert.                                                                                                  |
| **Network error on save (no response)**                      | "Connection failed. Check your internet and try again." with **"Try again"**; draft and edit mode kept.                                                                                                                                       |
| **Offline**                                                  | `navigator.onLine` is false → "Save changes" shows M49a instead of sending; map area M39. Draft survives in the open page only. **[once PWA]** "Edit" also works on a trip opened offline.                                                    |
| **Server error (5xx)**                                       | M43; draft kept.                                                                                                                                                                                                                              |
| **Trips burst limit** (200 / 15 min)                         | "Too many requests. Try again in 15 minutes."; draft kept.                                                                                                                                                                                    |
| **Mobile screen** (320–375 px)                               | Save/Cancel in a bar pinned to the bottom; "Move up" / "Move down" to reorder; touch targets ≥ 44 px; the header doesn't wrap into a third of the screen; the map doesn't capture vertical scrolling; the forecast strip scrolls sideways (audit Group 5, NFR-A5). |
| **No access: viewer**                                        | "Edit" hidden, M23.                                                                                                                                                                                                                           |
| **No access: not a member**                                  | M20, the same whether the trip exists or not.                                                                                                                                                                                                 |
| **No access: link visitor**                                  | Public page has no edit controls (C16).                                                                                                                                                                                                       |
| **No access: role changed to viewer / removed mid-edit**     | 403 → M23 / 404 → M21.                                                                                                                                                                                                                        |
| **Plan limit: daily search limit** while adding attractions  | M1 in the panel (+ M2 for unverified); reorder, remove, notes and save keep working.                                                                                                                                                         |
| **Past trip, Add attractions**                               | Works: a search may have a past start (`allowPast` on `/attractions`); there is simply no forecast.                                                                                                                                           |
| **Plan limit: search burst**                                 | M3 in the panel (the burst limiter exists today).                                                                                                                                                                                             |
| **Plan limit: 50 attractions**                               | M46.                                                                                                                                                                                                                                          |
| **Plan limit: Free owner, trip outside the editable set**    | M27; delete allowed.                                                                                                                                                                                                                          |
| **Plan limit: Free editor in a Plus owner's trip**           | Can edit; searches use the editor's own daily limit (`plan.limits.searchesPerDay`).                                                                                                                                                          |
| **Global budget: OpenTripMap used up**, uncached place       | M35a in the panel; cached places still load.                                                                                                                                                                                                  |
| **Provider down: OpenTripMap**                               | M35 in the panel.                                                                                                                                                                                                                             |
| **Provider down: forecast** (browser)                        | M36; editing works.                                                                                                                                                                                                                           |
| **Global budget: Gemini used up**                            | **[once AI]** Only the AI panel (M34); existing suggestions can still be added.                                                                                                                                                              |
| **Plan downgraded: owner's Plus ends while an editor edits** | 403 `TRIP_FROZEN` → M26.                                                                                                                                                                                                                      |
| **Plan downgraded: owner's trip falls outside the Free set** | 403 `TRIP_OVER_FREE_LIMIT` → M27.                                                                                                                                                                                                             |
| **Plan upgraded while M27 shows**                            | **[once Stripe]** After Checkout and the sync (M31), the trip is editable without logging out.                                                                                                                                               |
| **Same user, two tabs**                                      | 409 → M23a. **[once Socket.IO]** The banner (M47) first.                                                                                                                                                                                     |
| **Saved attraction's data changed upstream**                 | The saved copy stays; only newly added ones use new data.                                                                                                                                                                                     |
| **Deleting a Free AI trip**                                  | Frees the AI slot (C10).                                                                                                                                                                                                                      |
| **Deleting while a collaborator edits**                      | Their save gets 404 → M21. **[once Socket.IO]** They get M21 at once.                                                                                                                                                                        |

## 5. Interface and copy

### 5.1 Trip page, read-only

- Header: title, destination, dates (one line on desktop; on mobile, title on one line and dates
  under it, no sticky wrap). Under it, when needed: M23, M26, or M27.
- Actions: **Edit** (when `access.canEdit`); **Delete trip** (owner, in a "⋯" menu on mobile).
- Blocks: forecast (loading / forecast / M36 / M40 / M40a), notes (hidden when empty), numbered
  attraction list matching the map markers, map.
- Empty list: **"No attractions yet."**

### 5.2 Edit mode

- **Title**: label "Title", placeholder "Trip title".
- **Dates**: start and end date inputs, label "Dates".
- **Destination**: text with a lock icon; hint "The destination can't be changed after saving."
- **Notes**: label "Notes", placeholder "Add notes for this trip"; counter "[n]/[limit]" from 90%.
- **Attractions**: each row: drag handle (desktop), number, name, **Move up** / **Move down** (icon
  buttons with these accessible labels), **Remove**. Below: **Add attractions**.
- **Add attractions panel**: "Add attractions near [destination]"; results with **Add** or
  **Added** (disabled). Hint "Each new search uses 1 of today's searches ([used]/[limit])." (used
  from the latest `/attractions` response or `/me` `usage`, limit from `/me` `plan.limits`).
- **Action bar**: **Cancel** · **Save changes** ("Saving…" while saving). Sticky at the bottom on
  mobile.

### 5.3 Messages

Reused word for word: M1, M3, M20, M21, M23, M23a, M26, M27, M31, M35, M35a, M36, M39, M40, M40a,
M43, "Upgrade to Wandr Plus", and from §6.10: "Connection failed. Check your internet and try
again.", "Too many requests. Try again in 15 minutes.".

New (**New**, copy agreed 2026-12-14; to be added to architecture §6 and `messages.js`). `[n]`, `[limit]`
and `[years]` are filled in from `/me` `plan.fixed` (E8):

| ID   | When                                  | Text                                                                                                                                                              |
| ---- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M44  | Title empty                           | Add a title for this trip                                                                                                                                         |
| M44a | Title too long                        | Titles can be up to [n] characters                                                                                                                                |
| M44b | Notes too long                        | Notes can be up to [n] characters                                                                                                                                 |
| M45  | End before start                      | The end date can't be before the start date                                                                                                                       |
| M45a | Too long                              | A trip can be up to [n] days long                                                                                                                                 |
| M45b | Start date moved into the past        | The start date can't be in the past                                                                                                                               |
| M45c | Start too far ahead                   | The start date can be up to [years] years ahead                                                                                                                   |
| M46  | Attraction limit reached              | A trip can have up to [n] attractions. Remove one to add another.                                                                                                 |
| M47  | Live-conflict banner (E2)             | Someone else just saved changes to this trip. Reload to see them before you save. — **Reload**                                                                    |
| M48  | Cancel or Reload with unsaved changes | **Discard your changes?** Your changes to this trip won't be saved. — **Discard** / **Keep editing**                                                              |
| M48a | Leaving the page with unsaved changes | **Leave without saving?** Your changes to this trip won't be saved. — **Leave** / **Keep editing**                                                                |
| M49  | Delete failed                         | Couldn't delete this trip. Try again in a moment.                                                                                                                 |
| M49a | Save while offline                    | You're offline. Keep this page open and save when you're back online.                                                                                             |
| M50  | Delete, trip not shared               | **Delete this trip?** This can't be undone. — **Delete trip** / **Cancel**                                                                                        |
| M50a | Delete, trip has collaborators        | **Delete this trip?** It will also be removed for the [n] people you shared it with, together with its chat. This can't be undone. — **Delete trip** / **Cancel** |
| —    | Toasts                                | Changes saved · Trip deleted                                                                                                                                      |

## 6. Out of scope (what we are NOT doing now)

- Changing a trip's destination; multi-city trips (E1).
- Auto-save, field-by-field saving, live co-editing.
- Merging conflicting edits (the user reloads and redoes, UC-4 E3).
- Keeping an unsaved edit after the tab is closed.
- Undo, version history, restoring a deleted trip.
- Per-day itinerary, times, custom places, editing a saved attraction's details.
- Members and roles from the edit form (sharing feature).
- Building Socket.IO, the AI assistant, offline support or Stripe (E6).
- Notifications about edits beyond the in-app `trip:updated`.
- Duplicating your own trip (C17).
- Aborting stale requests (audit Group 5: only worth it with search-as-you-type).
- Code splitting (PWA feature), production log fix (own `fix/` branch), README, major upgrades.

## 7. Technical plan

**Server first** (merges and goes live before the client, Definition of Done):

- **Limits into `LIMITS`** (rule 2): `tripMaxDays: 30`, `tripMaxYearsAhead: 2`,
  `tripNotesMaxChars: 1000`. `utils/tripDates.js`, `validators/trip.validators.js` (title, notes,
  `MAX_ATTRACTIONS`) and the Trip schema read them instead of their own constants. All of them plus
  `tripTitleMaxChars` and `attractionsPerTrip` go into `UI_LIMITS` for `/me`. Architecture §3.2
  gets the rows. The client's `lib/tripDates.js` keeps its copy, checked by the parity test.
- **`GET /trips/:id` returns `access`**: `{ role, canEdit, editDeniedCode, canDelete }`, from
  `can(ctx, 'edit')` / `can(ctx, 'delete')` on the context `requireTripAccess('view')` already
  loaded. The client shows Edit / M23 / M26 / M27 from it. Architecture §8.3 updated.
- **Duplicate `xid` → 400 `VALIDATION_ERROR`** in `updateTripValidator` and `createTripValidator`.
- **`GET /trips` adds `role` to each trip** (`owner` / `editor` / `viewer`, from `members`, already
  loaded), so the My Trips card shows **Delete trip** to the owner only. Architecture §8.3 updated.
- **Notes trimmed in the validator** before the length check (today only the schema trims).
- **Already in place, kept and covered by tests:** full PATCH with `version` and 409
  (`tripService.update`), the start-date rule only on a changed start, the end-date and 30-day
  check on create and PATCH, `can(edit)` / `can(delete)` on the routes, C4, counter release on
  delete. (The audit's "`endDate >= startDate` validator runs on create/save only" no longer
  applies: PATCH runs `checkEndDate`, and the schema validator handles updates.)

**Client** (one PR after the server is live, in two commits: 1. the read-only trip page and the
delete flow, 2. edit mode; each commit passes lint, format and tests on its own):

- `api/trips.js`: `updateTrip(id, { version, title, startDate, endDate, notes, savedAttractions })`
  replaces `updateTripNotes`; `getTrip` returns `{ trip, access }`.
- `pages/TripPage.jsx` split into a read-only view and an edit form (`components/trips/`):
  `TripEditForm`, `AttractionEditList` (Move up / Move down / Remove, keyed by `xid`),
  `AddAttractionsPanel` (reuses `AttractionList` with `getAttractions({ lat, lng, start, end,
  place })` for the stored destination, its `placeId` and the form's dates), `TripActionBar`.
- Edit state in a `useTripEdit(trip)` hook over a pure `tripEditReducer` (set field, add, remove,
  move; `isDirty`, field errors from `lib/tripDates.js` and the `/me` limits), so it can be tested
  without JSX. Not `tripDraft`: that name is the guest's search draft (`lib/tripDraft.js`).
- Start date: `lib/tripDates.js#startDateError` rejects any past start (it was written for the
  search form). Editing applies its past-start part only when the start date **changed** (B14),
  so a past trip stays saveable.
- Unsaved-changes guard: React Router `useBlocker` (data router) → M48a dialog; `beforeunload`
  while dirty.
- One `DeleteTripDialog` (M50 / M50a, `Dialog` + `danger`), used by `TripPage` and `TripCard`;
  M49 on failure.
- Toasts: a small `ui/Toast` with `role="status"` (no library).
- Map: `TripMap` takes numbered markers; icons memoised per number, the `Set` built in `useMemo`;
  `dragging` off for one-finger touch on mobile so the page scrolls.
- Forecast area: loading / M36 / M40 / M40a states; `ForecastStrip` scrolls sideways below `sm`.
- Header: no sticky wrap on mobile; the map's offsets no longer depend on header height.
- `<Link><Button/></Link>` on the trip error state and My Trips' "New trip" → one `<Link>` styled
  with `buttonClasses` (a button inside a link is invalid HTML: two Tab stops and two announcements
  for one control). Navbar and NotFound stay for later.
- `TripCard` shows **Delete trip** only when `trip.role === 'owner'`.

**Audit Group 5 items this feature takes over** (mark "Fixed by `feature/trip-editing`" in audit
§6 when they land):

1. Delete flow implemented twice (TripCard inline confirm vs TripPage `window.confirm`).
2. `PATCH /trips/:id` notes endpoint without UI.
3. TripPage weather loading and errors not shown.
4. TripPage and TripCard delete errors are silent.
5. Map markers re-created on every render.
6. Trip page responsive and accessibility items: ForecastStrip on narrow screens, sticky header
   wrapping and the map's offsets, `<Link><Button/>` on the trip error state and My Trips' "New
   trip", 44 px touch targets, the map catching touch scroll.

**To check against the shared rules:**

- Limits only in `LIMITS`, the client reads them from `/me` (rule 2, E8).
- New messages M44–M50a in architecture §6 and `messages.js`, checked by `messages.test.js`.
- No new dependency: drag and drop is native HTML5, desktop only (E9).

## 8. How to test

**Automated (server, external services mocked):**

- `GET /trips/:id` `access` for owner, editor, viewer, frozen editor, owner over the Free limit.
- `GET /trips` gives each trip the caller's `role`.
- PATCH and DELETE go through `can(edit)` / `can(delete)` (table test covers `can()` itself).
- PATCH validation: empty / 101-character title; 1,001-character notes; end < start; 31-day trip;
  start > 2 years ahead; start moved into the past → 400. Past trip with only notes changed → 200.
  51 attractions → 400. Duplicate `xid` → 400 (also on create).
- 409: two PATCHes with the same `version` → second gets `TRIP_VERSION_CONFLICT`, first kept.
- Access mid-edit: viewer → 403 `TRIP_VIEWER_READ_ONLY`; owner downgraded → editor 403
  `TRIP_FROZEN`; removed → 404; owner over the Free limit → 403 `TRIP_OVER_FREE_LIMIT`; after
  deleting an older trip → 200 (C4).
- Delete: owner only; frozen and over-limit trips deletable; counter goes down in the right bucket.
- `GET /trips/:id` never calls OpenTripMap (fetch guard).
- Date-limit parity test passes after moving the limits to `LIMITS`; `/me` sends the new fixed
  limits.
- Searching from the panel is the same `/attractions` request, already covered by
  `api.searchLimits.test.js` (counted once, against the searching user).
- **[once Socket.IO / AI]**: `trip:updated` / `trip:deleted` emitted; chat and AI messages deleted
  with the trip.

**Client:**

- `tripEditReducer`: add (end, duplicate, 50 limit), remove, move up/down at the edges, `isDirty`,
  field errors for every M44–M45c case; a past trip with an unchanged start has no M45b.
- Unsaved-changes guard on Cancel, route change and reload.
- Save error mapping: 409 → M23a, 404 → M21, the three 403s → M23 / M26 / M27, no response →
  "Connection failed…".

**Manual (live site, test accounts):**

1. Plus owner: edit every field, reorder (buttons and drag), add from search, save, reload:
   everything kept.
2. Same trip in two tabs: save in one, then save in the other → M23a; Reload → latest version.
3. Viewer (test data): no Edit, M23. Link visitor: no edit controls.
4. Downgraded owner (test data): owner with 3+ manual trips → M27 on the 3rd; delete an older one
   → the 3rd becomes editable. Editor of that owner → M26.
5. Delete from the card and from the page: same dialog; a failed delete (DevTools offline) → M49.
6. Leave with unsaved changes (link, back button, tab close) → confirmation each time.
7. DevTools offline → M49a; back online → save works with the same draft.
8. Mobile 375 px and 320 px: action bar, touch targets, reorder buttons, header, forecast strip,
   scrolling past the map.

## 9. Progress log

- 2026-12-14 v1: spec drafted; decisions E1–E3 agreed.
- 2026-12-14 v2: date rules follow the existing `tripDates` code (E4, E5); Group 5 items added.
- 2026-12-14 v3: E6–E8 agreed. Not-yet-built modules marked **[once …]**; search counting moved
  to `feature/search-limits`; the guest draft moved to [trip-draft.md](trip-draft.md); limits in
  copy come from `/me`; the 2-year cap kept; `GET /trips/:id` gains `access`; duplicate `xid`
  rejected; technical plan written.
- 2026-12-14: E9 (native drag on desktop, buttons everywhere) and the copy M44–M50a agreed.
  No open questions.
- 2026-12-14 v4: updated after trip-draft and search limits were merged: search counting applies
  directly (no "[once search limits]"), the panel sends the trip's `placeId`, past trips can search;
  edit state renamed `useTripEdit` / `tripEditReducer` (not `tripDraft`); start-date rule only on a
  changed start on the client too; `GET /trips` adds `role` for the card's Delete; My Trips' "New
  trip" `<Link><Button/>` fixed too. Forecast keeps `tz: 'auto'` (Open-Meteo works out the zone
  from the coordinates; a stored zone would change nothing). No open questions.
- 2026-12-15: release plan: PR 1 server, then one website PR in two commits (read-only page and
  delete, then edit mode).
- 2026-12-15: Server part done (PR 1): `LIMITS.tripNotesMaxChars` / `tripMaxDays` /
  `tripMaxYearsAhead` (read by `tripDates.js`, the validators and the Trip model; title, notes,
  length, years ahead and attractions sent in `/me` `plan.fixed`; architecture §3.2 rows);
  `GET /trips/:id` adds `access` (`can.js#accessSummary`); `GET /trips` adds `role` per trip;
  duplicate `xid` → 400 on create and edit (spaces ignored); notes trimmed before the length check.
  Tests: `api.tripEditing.test.js` (access for owner, editor, viewer, frozen editor, owner over the
  Free limit and after a deletion; role in the list; every validation case; past trip saved with
  only notes changed; order kept; `/me` limits; no provider call on open). **Left:** the website
  PR (two commits) after the server is live.
- 2026-12-15: Website commit 1 (read-only page and delete): `DeleteTripDialog` (M50 / M50a, M49; an
  already deleted trip counts as deleted) used by the trip page and the card (owner only, by
  `role`); `ui/Toast` and "Trip deleted" on My Trips (router state, shown once); trip page with the
  title, the M23 / M26 / M27 note from `access` (`messages.js#codeMessage`), forecast states
  (`lib/tripView.js#forecastState`: M40a, M40, loading, M36), notes, numbered list and markers,
  "No attractions yet."; map icons built once; one-finger drag off on touch screens; ForecastStrip
  scrolls sideways; 44 px delete and heart buttons; `<Link><Button/>` fixed on the trip error state
  and My Trips; header no longer sticky. Copy M49, M50, M50a, toast and empty list in architecture
  §6.12. `updateTripNotes` removed (unused). Tests: `tripView.test.js` (3 time zones), messages.
  Audit items marked. **Left:** commit 2 (edit mode); the "⋯" menu on mobile comes with Edit.
- 2026-12-15: Website commit 2 (edit mode): `lib/tripEdit.js` (state from the trip, reducer for
  set / add / remove / move, `isDirty`, `validateEdit` with M44–M46 and limits from `/me`, the
  past-start rule only on a changed start, `updatePayload`); `AuthContext` keeps `plan` and `usage`
  from `/me` (also refreshed after login and registration) and `setSearchesToday`;
  `components/trips/TripEditor` (fields, locked destination, notes counter from 90%, sticky action
  bar on mobile, save with 409 / 404 / 403 / offline / no response handling, `useBlocker` + M48a,
  `beforeunload`, M48 on Cancel and Reload), `AttractionEditList` (Move up / Move down / Remove,
  44 px, native drag only with a mouse), `AddAttractionsPanel` (dates taken when it opens, so
  changing them doesn't fire searches; hint "[used]/[limit]"; Add / Added; M46; M1 / M3 / M35 /
  M35a), `ui/ConfirmDialog`; `api/trips.js#updateTrip`; copy M44–M48a, M49a and the edit-mode
  buttons in architecture §6.12. Tests: `tripEdit.test.js` (reducer, dirty, every validation
  message, M45b under 3 time zones, payload), messages. **Deviation:** no "⋯" menu on mobile; Edit
  and Delete sit side by side and wrap (decide on review).
- 2026-12-16: the **[once Socket.IO]** criteria are built by `feature/group-chat`: live `trip:updated` (refetch, or M47 while editing), `trip:deleted` → M21 for every member with the trip open, messages deleted with the trip.
- 2026-12-16: the **[once Stripe]** criteria were built by `feature/wandr-plus`: **Upgrade to Wandr Plus** under M27, and the trip is editable after upgrading without logging out. Still waiting: **[once AI]**, **[once PWA]**, **[once alerts]**.
- 2026-12-16: the **[once AI]** criteria are built by `feature/ai-assistant`: **Add to trip** in edit mode adds to the draft (E3) with the duplicate and 50 rules, and suggestions can still be added while the Gemini budget is used up. Still waiting: **[once PWA]**, **[once alerts]**.
- 2026-12-17: the **[once PWA]** criterion is built by `feature/pwa`: **Edit** works on a trip opened offline (a copy on the device); **Save changes** shows M49a until the connection is back, then saves with the copy's `version` (409 → M23a as before). **Add attractions** is disabled offline with "You're offline.". The map area shows M39 offline everywhere (`TripMap`). Still waiting: **[once alerts]**.
- 2026-12-17: the **[once alerts]** criterion is built by `feature/forecast-alerts`: alert references are kept per trip date, so new days after a date change only get a baseline and days that left the trip are dropped; a date change alone sends no alert. Nothing is waiting any more.
