# Trip folders

**Status:** draft (v4, 2026-12-16). Decisions F1–F12 and copy agreed; technical plan next
**Priority:** Cut first (Plan Stage 2 cut list)
**Risk level:** minimal (Plan Stage 3: the brief's bullets are the spec; this short spec only settles the gaps)
**Uses shared modules:** PLANS / can()

## 1. Goal

**For the user:** a Plus user can have up to 100 trips of their own plus any number shared with them. Past that point a single list is hard to use. Folders let them group trips the way they think about them ("Summer 2027", "Weekend ideas", "Done"), shared trips included. Nobody else can see a user's folders.

**For the business:** folders cost nothing to run (no external service, no budget) and add one more reason to keep Plus. When Plus ends, the folders are hidden, not deleted, so the user has a reason to come back (M30).

## 2. Use cases

- **Brief 3.10** Trip folders; **3.9** (folders hidden when a subscription ends).
- **Decisions** A6, B12 (Stage 1 decisions): nothing is deleted on a downgrade; folders are personal and can hold shared trips.
- **architecture.md** §1.2 (Plus only, own and shared trips), §1.3 (`fileInFolder`: any member, actor on Plus), §2.2 (hidden, not deleted, "Unsorted" on upgrade), §2.3 (folders hidden with their shared trips when the user's own Plus ends), §3.1 and C6 (no number limit, a trip is in at most one of the user's folders), §6.4 (M30), §8.3 (`/folders`, `PATCH /trips/:id/folder`), §9.2 (`Folder`, `members[].folder`), §9.5 (folders deleted with the account), §12 (`trips` burst limiter).
- **Related specs:** `wandr-plus.md` (P2: return to the starting page after upgrading; P10: M27a/M30 banners), `trip-sharing.md` (S4: re-adding a former member), `trip-editing.md` (deleting a trip).

Already settled and **not** reopened here: Plus only; no limit on the number of folders (C6); a trip is in at most one of the user's folders (C6); folders are personal and other members never see them (B12); on downgrade, folders are hidden and nothing is deleted (A6); deleting a trip takes it out of every folder.

**Decisions for this spec (agreed 2026-12-16):**

| #   | Decision |
| --- | -------- |
| F1  | **Folders live on My Trips only** (brief 3.10). Each folder is a collapsible section, followed by **Unsorted** for trips that aren't in a folder (Q1 a). Trips are moved only from My Trips, not from the trip page (Q4 a). |
| F2  | **New trips land in Unsorted:** trips saved by hand, AI trips, copies from a link, and trips newly shared with the user. There's no folder choice when saving. |
| F3  | **Moving a trip:** **Move to folder** in the trip card's "⋯" menu opens a dialog that lists the user's folders A–Z and **Unsorted**, with the current one selected, plus **New folder…**, which creates a folder and selects it. There's no drag-and-drop. |
| F4  | **Deleting a folder never deletes trips.** Its trips move to Unsorted. The user confirms only when the folder holds trips (M76); an empty folder is deleted at once. |
| F5  | **Folder names** are trimmed and 1–60 characters long. Only an **exact** duplicate of one of the user's names is refused; names that differ only in case, such as "Summer 2027" and "summer 2027", are both allowed (Q3 b). "Unsorted" is reserved in any case, so there are never two "Unsorted" headings. Emoji are allowed as ordinary text. |
| F6  | **Order:** folders A–Z (locale-aware, ignoring case), then Unsorted. Inside each section, trips keep today's My Trips order. |
| F7  | **Empty states:** an empty folder stays visible with "No trips in this folder yet."; Unsorted is hidden when empty. A Plus user with no folders sees My Trips as today, plus **New folder**. |
| F8  | **Free users see New folder with a Plus label** (Q2 a). Selecting it shows M74 with **Upgrade to Wandr Plus**; after paying they return to My Trips (P2). Guests, unverified users and Partners never see it. |
| F9  | **Downgrade:** as architecture §2.2. Sections disappear and all trips show in one list in today's order. M30 is a second line in the M27a banner (P10), closed with its ×, only if the user has at least one folder. Folder filing is kept, shared trips included, so on upgrade every trip the user still has is back in its folder (Q7). There are no folder controls while on Free (apart from F8). |
| F10 | **Collapsed sections are remembered on the device.** The first visit shows every section expanded. If the device can't store it, every section is expanded. |
| F11 | **Shared trips:** only the user's own plan counts, not the owner's, so a frozen trip can be filed too. A user who is removed or leaves a trip loses it from their folder. If they're added again (S4), it lands in Unsorted. |
| F12 | **Trip card menu:** the card's trash button becomes a "⋯" menu: **Move to folder** (Plus only) and **Delete trip** (owner only, through `DeleteTripDialog` as today). A card with neither shows no menu. **Leave trip** stays on the trip page only. On Free the card is as today: no Move to folder (F9). |

**Answered questions (2026-12-16):**

- **Q1. My Trips layout** → (a) collapsible sections, one per folder, then Unsorted (F1).
- **Q2. What a Free user sees** → (a) **New folder** with a Plus label that opens M74 and the upgrade (F8).
- **Q3. Names that differ only by case** → (b) both allowed; only exact duplicates are refused, as the planned index `{ user, name }` does (F5).
- **Q4. Moving from the trip page** → (a) no, only from My Trips (F1).
- **Q6. How long M30 shows** → in the M27a banner, closed with it (F9); wandr-plus §5 aligned.
- **Q7. Shared trips after a downgrade** → kept in their folders, only hidden (F9); architecture §2.3 reworded.
- **Q5. Card menu** → "⋯" with Move to folder + Delete trip; Leave stays on the trip page; Free cards as today (F12).

## 3. Acceptance criteria

**Seeing folders**

- [ ] A Plus user's My Trips shows **New folder**, then one section per folder (A–Z, F6) with its name and trip count, then **Unsorted** (only if it has trips).
- [ ] Each section can be collapsed and expanded. The state is remembered on the device (F10).
- [ ] An empty folder shows "No trips in this folder yet." (F7).
- [ ] Shared trips appear in the user's folders like their own trips, with the same card labels (role, "Shared by…", "New").
- [ ] Other members never see this user's folders, and the user never sees theirs.
- [ ] A Plus user with no folders sees the list as today, plus **New folder**.

**Creating, renaming, deleting**

- [ ] **New folder** opens a dialog with a Name field. **Create** saves it, the new section appears, and the toast says "Folder created".
- [ ] Names are trimmed. Empty → M73; over 60 characters (from PLANS) → M73a; exactly the same name as one of the user's folders, after trimming → M73b (a name that differs only in case is allowed, F5); "Unsorted" in any case → M73c. The dialog stays open with the typed name.
- [ ] **Rename** in the section's "⋯" menu opens the same dialog filled in. **Save** applies the same rules (changing only the case of the folder's own name is allowed) and shows "Folder renamed".
- [ ] **Delete folder** in the section's "⋯" menu: a folder with trips asks M76; an empty one is deleted at once. Its trips move to Unsorted, no trip is deleted, and the toast says "Folder deleted".
- [ ] There's no limit on the number of folders (C6).

**Moving trips**

- [ ] The trip card's trash button is replaced by a "⋯" menu with **Move to folder** (Plus) and **Delete trip** (owner); a card with neither has no menu (F12).
- [ ] **Move to folder** in a trip card's "⋯" menu opens the dialog (F3). **Move** files the trip and shows "Trip moved". Choosing **Unsorted** takes it out of its folder.
- [ ] **New folder…** inside the dialog creates a folder (same rules) and selects it. The trip moves only when the user selects **Move**.
- [ ] A trip is in at most one of the user's folders; moving it takes it out of the old one (C6).
- [ ] New trips, copies and newly shared trips appear in Unsorted (F2).
- [ ] Deleting a trip, leaving it or being removed from it takes it out of the folder at once.
- [ ] Every folder action is checked on the server: folder routes need Plus, moving a trip needs `can(fileInFolder)`. The client only hides controls.

**Free users and downgrades**

- [ ] A Free user sees **New folder** with a Plus label (F8). Selecting it shows M74 with **Upgrade to Wandr Plus**; after paying they return to My Trips with their folders.
- [ ] When Plus ends, My Trips shows every trip in one list, with no sections and no folder controls. M30 is shown (with M27a) if the user has at least one folder. Nothing is deleted.
- [ ] When the user upgrades again, the folders come back with every trip still in them, shared ones included (Q7); trips saved or shared while on Free are in Unsorted. No logout is needed: My Trips reloads trips and folders when the plan changes.
- [ ] A plan change while My Trips is open applies on the next folder action (403 → `/me` is read again) or when the window regains focus (wandr-plus spec).

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| **Empty data:** no trips at all, Plus | Today's empty My Trips, plus **New folder**. |
| **Empty data:** folder with no trips | Shown with "No trips in this folder yet."; can be renamed or deleted (no confirmation). |
| **Empty data:** every trip is in a folder | Unsorted is hidden. |
| **Invalid input:** empty, spaces only, over 60 characters, duplicate, "Unsorted" | M73 / M73a / M73b / M73c; nothing saved. |
| **Invalid input:** name with emoji or non-Latin letters | Allowed as text; the 60-character limit applies. |
| **Names that differ only in case** ("Summer 2027", "summer 2027") | Both allowed (F5); they sort next to each other. |
| **Name with spaces around an existing one** (" Summer 2027 ") | Trimmed first, so it's an exact duplicate → M73b. |
| **Two tabs create the same name at once** | One is saved, the other gets M73b. |
| **Folder deleted in another tab, then a trip is moved into it** | M75; the dialog closes and My Trips reloads. |
| **Folder renamed in another tab** | The old name shows until the next load; moving into it still works. |
| **Trip deleted, or access lost, before Move** | M21; My Trips reloads. |
| **Trip deleted while in a folder** | It disappears from the folder; the folder may become empty (F7). |
| **Removed from or leaving a shared trip** | The trip leaves the folder with the access. If the user is added again, it's in Unsorted (F11). |
| **Owner's Plus ended (frozen trip)** | It can still be filed by a Plus member (F11); its own read-only rules don't change. |
| **No access:** Free, unverified or Partner calls a folder route | 403 `PLUS_REQUIRED`; the UI never offers it (F8). |
| **No access:** another user's folder or trip ID | 404; looks the same as an ID that doesn't exist. |
| **Plan downgraded with a folder dialog open** | The next action gets 403 → `/me` is read again → the list switches to one list with M30. |
| **Downgraded user deletes a trip that was in a folder** | It's gone from the folder too; on upgrade the folder is shorter or empty. |
| **Plan limit reached** | Folders have no limit (C6). The `trips` burst limiter caps how fast folders can be created: "Too many requests. Try again in 15 minutes." |
| **Plus at 100 trips** | Folders aren't affected; shared trips don't count. |
| **Global daily budget used up** | Not relevant: folders use no external service. |
| **Network error** | "Connection failed. Check your internet and try again."; dialogs keep the typed name. |
| **Offline** | New folder, Rename, Delete folder and Move are disabled with "You're offline." |
| **Server error (5xx)** | M43. |
| **Double tap on Create or Move** | The button is disabled while the request runs, so one folder is created. |
| **Device can't store collapsed state** | Every section is expanded (F10). |
| **Very long folder name** (60 characters) | Cut with "…" in the section header and the dialog list; full in the Rename field. |
| **Many folders** (e.g. 30) | The Move dialog list scrolls; **New folder…** stays at the bottom. |
| **Mobile screen** (320–375 px) | Section headers are full width with the count and "⋯" on the right; dialogs are full-screen sheets; touch targets ≥ 44 px. |
| **Account deleted** | Folders are deleted with it (architecture §9.5). |

## 5. Interface and copy

### 5.1 My Trips (Plus)

- **New folder** button above the list (on mobile, next to the page title).
- Section header: folder name · "[n] trips" ("1 trip") · collapse arrow · "⋯" menu with **Rename** / **Delete folder**.
- Last section: **Unsorted** · "[n] trips"; no "⋯" menu.
- Empty folder: "No trips in this folder yet."
- Trip card "⋯" menu (replaces the trash button, F12): **Move to folder** and, for the owner, **Delete trip** (same `DeleteTripDialog`). Leave trip stays on the trip page.

### 5.2 My Trips (Free)

- Trip cards as today: Delete trip for the owner (in the "⋯" menu), no Move to folder (F12).
- **New folder** with a small "Plus" label (F8) → M74 with **Upgrade to Wandr Plus** / **Cancel**.
- After a downgrade with folders: M30 under M27a, until dismissed.

### 5.3 Dialogs (full-screen sheets on mobile)

- **New folder** — label "Name", placeholder "e.g. Summer 2027" — **Create** (Creating… while waiting) / **Cancel**.
- **Rename folder** — the same field, filled in — **Save** (Saving…) / **Cancel**.
- **Move to folder** — radio list of folders A–Z and **Unsorted** (current one selected); **New folder…** at the bottom — **Move** (Moving…) / **Cancel**.
- M76 for deleting a folder with trips.

### 5.4 Messages

Reused word for word: M21, M30, M43, "Upgrade to Wandr Plus", "You're offline.", and from §6.10 "Connection failed. Check your internet and try again." and "Too many requests. Try again in 15 minutes."

New (agreed 2026-12-16; added to architecture §6.18, to `messages.js` with the code; M73 follows the last ID, M72). No message repeats the typed name (architecture §6 rule).

| ID   | When | Text |
| ---- | ---- | ---- |
| M73  | Folder name empty | Add a name for this folder |
| M73a | Folder name too long | Folder names can be up to [n] characters |
| M73b | Exact name already used (F5) | You already have a folder with this name |
| M73c | Name is "Unsorted" | This name is used for trips outside folders. Choose another name. |
| M74  | Free user selects New folder | Folders are a Wandr Plus feature — **Upgrade to Wandr Plus** / **Cancel** |
| M75  | Folder deleted meanwhile | This folder no longer exists. |
| M76  | Delete a folder with trips ([n] = trips) | **Delete this folder?** Its [n] trips will move to Unsorted. No trips are deleted. — **Delete folder** / **Cancel** |
| —    | Toasts | Folder created · Folder renamed · Folder deleted · Trip moved |
| —    | Section and card texts | Unsorted · [n] trips · 1 trip · No trips in this folder yet. · Move to folder · Rename · Delete folder |
| —    | Dialog texts | §5.3 |

## 6. Out of scope (what we are NOT doing now)

- Folders inside folders.
- Sharing a folder, or showing folders to other members or on the public link page.
- A trip in more than one folder (C6); tags or labels.
- Drag-and-drop, moving several trips at once.
- Choosing a folder when saving a trip, copying it or being added to it (F2); moving from the trip page (F1, Q4).
- Folder colours, icons or a manual order; sorting or searching inside folders.
- A limit on the number of folders (C6).
- Managing folders while on Free (hidden until upgrade, F9).
- Grouping by folder in the comparison picker (comparison is its own feature).

## 7. Technical plan

**Checked against the code (2026-12-16):** `can.js` already has `fileInFolder` (any member, actor on Plus, table-tested); `PLANS.*.folders` exists; `Trip.members[].folder` exists (default `null`); `sharingService` builds a re-added member without `folder` (F11 holds); `/me` has no folder data; there's no `Folder` model, no folder route and no "⋯" menu component yet. 60 characters becomes `LIMITS.folderNameMaxChars`, also sent in `/me` `plan.fixed`.

### 7.1 Server

- **Model** `models/Folder.js`: `{ user, name }`, timestamps, unique index `{ user: 1, name: 1 }` (case-sensitive, Q3 b). Added to `scripts/sync-indexes.js` MODELS; the PR lists the new index.
- **Name rules** `utils/folderName.js#checkFolderName(raw)` → trimmed name or `ApiError`: empty → 400 `FOLDER_NAME_EMPTY` (M73); over `folderNameMaxChars` → 400 `FOLDER_NAME_TOO_LONG` (M73a); `unsorted` in any case → 400 `FOLDER_NAME_RESERVED` (M73c). Non-string → `VALIDATION_ERROR`. Length counted the same way as `reviewMaxChars`.
- **Service** `services/folderService.js` is the only user of the `Folder` model (guard test, like `ratingService`): `list(userId)` (`[{ id, name }]`), `create`, `rename` (duplicate key 11000 → 409 `FOLDER_NAME_TAKEN`, M73b; not the caller's or missing → 404 `FOLDER_NOT_FOUND`, M75), `remove` (deletes the folder, then `tripService.clearFolder`), `exists(userId, id)`, `deleteForUser(userId)`.
- **Trip side** stays in `tripService` (Trip model rule): `setFolder({ ctx, folderId })` = one `updateOne` on the caller's member entry (`members.$.folder`), no `version` bump; `clearFolder(userId, folderId)` = one `updateMany` with `arrayFilters` on `{ m.user, m.folder }`. A folder ID that no longer exists reads as Unsorted, so a move racing a delete can't hide a trip.
- **Plan gate** `middleware/requireAccount.js#requireFeature('folders')` → 403 `PLUS_REQUIRED` unless `PLANS[planKeyOf(user)].folders` (Free, unverified, Partner refused).
- **Routes** `routes/folders.routes.js` (`tripLimiter` → `verifyJWT` → `requireFeature('folders')`): `GET /folders`, `POST /folders { name }` (201 `{ folder }`), `PATCH /folders/:id { name }`, `DELETE /folders/:id` (`{}`; trips go to Unsorted). `PATCH /trips/:id/folder { folderId | null }` in `trip.routes.js` → `requireTripAccess('fileInFolder')` → folder must be the caller's (`exists`) or 404 `FOLDER_NOT_FOUND` → `setFolder`. Another user's trip or folder → 404, never 401. CORS already allows PATCH and DELETE.
- **Lists:** `GET /trips` adds `folderId` per trip (the caller's own entry; `null` unless the caller's plan has folders, so Free sees one list). `/me` `trips.hasFolders` (one `exists` query) so M30 shows on Free without sending folders (F9).
- **Account deletion:** a `folders` step (`folderService.deleteForUser`) before `user` in `accountService` STEPS; `finish-deletions.js` picks it up.
- **Docs:** architecture §8.3 (folder routes and bodies), §9.2 (Folder model as built), §9.5, §21 (five `FOLDER_*` codes); the repo guide's server and client lines.

### 7.2 Client

- **API** `api/folders.js` (`listFolders`, `createFolder`, `renameFolder`, `deleteFolder`) and `api/trips.js#moveTrip(id, folderId)`.
- **Pure logic** `lib/folders.js`: `sortFolders` (`localeCompare`, base sensitivity, then exact name for a stable order), `groupTrips(trips, folders)` → sections + Unsorted (hidden when empty, unknown `folderId` → Unsorted), `nameError(raw, max)` for instant M73/M73a (the server stays the judge; M73b/M73c come from its codes), `collapsedStore(userId)` (localStorage key per user, every call in try/catch, F10). Tested under `node --test`.
- **Messages:** M73–M76 are in `messages.js` and architecture §6.18 already (this branch); the named texts (buttons, toasts, sections, dialogs) are added with the components. `errorMessage` maps `FOLDER_NAME_EMPTY/TOO_LONG/TAKEN/RESERVED/NOT_FOUND`. `PLUS_REQUIRED` already dispatches `plan:changed`.
- **UI primitive** `components/ui/Menu.jsx`: a small accessible "⋯" menu (button with `aria-haspopup`/`aria-expanded`, list of buttons, Escape and outside click close, focus goes back to the button, 44 px targets). No new library.
- **Components** `components/folders/`: `FolderSection` (header button with `aria-expanded`, name truncated, count, "⋯" Rename / Delete folder), `FolderNameDialog` (create and rename; keeps the typed name on any error), `MoveToFolderDialog` (radio list A–Z + Unsorted, scrolls, **New folder…** at the bottom opens the name dialog and selects the new folder), `NewFolderButton` (Plus: opens the dialog; Free: Plus label → M74 dialog with `UpgradeButton`, which returns to `/trips`; others: nothing). Deleting uses `ConfirmDialog` (M76) only when the folder has trips. Dialogs use `Dialog` `sheet` on mobile. Every action button is disabled while running and while offline (`useOnline`, "You're offline.").
- **TripCard** (F12): the trash button becomes `Menu` with **Move to folder** (when the page passes `onMove`) and **Delete trip** (owner, same `DeleteTripDialog`); no menu when neither applies.
- **My Trips** (`DashboardPage`): when `plan.limits.folders`, loads folders with `useFetch` next to `listTrips` and renders sections; otherwise today's single list. After any folder action both are refetched; `FOLDER_NOT_FOUND` → M75, close, refetch; trip 404 → M21, refetch.
- **DowngradeBanner:** adds M30 under M27a when `/me` `trips.hasFolders`, closed with the same × (F9, Q6).
- **Plan changes:** My Trips refetches trips and folders when `plan.key` changes (after `plan:changed`, focus or Checkout), so folders come back without logging out.

### 7.3 Waiting criteria from other specs

`docs/features/` was searched for **[once Folders]**; only `wandr-plus.md` has them. All are built here:

- §3 upgrade: folders come back without logging out, trips outside folders in Unsorted → plan-change refetch (7.2), `GET /trips` `folderId`.
- §3 downgrade, §5 (M27a block) and §5 "After a downgrade": M30 when they had folders → `/me` `trips.hasFolders` + `DowngradeBanner`.
- §5 locked controls: the locked folder control shows **Upgrade to Wandr Plus** → `NewFolderButton` on Free (F8, M74).
- §8 manual step 14: the folders part (downgrade hides them with M30, re-subscribing brings them back) → covered by §8 steps 7–8 here.
- `PLUS_REQUIRED` is already in `PLAN_CHANGE_CODES`, so a folder 403 re-reads `/me`.
- `account-settings.md`: folder cleanup on deletion → the `folders` step in `accountService`; trip deletion needs no folder cascade (filing lives on `members[]`).

When done, the wandr-plus progress log records **[once Folders]** as built by `feature/folders`.

### 7.4 Order of work

1. Server: model, name rules, service, routes, trip side, `/me`, account deletion, tests (§8), docs. Server PR merges and deploys first.
2. Client: `lib/folders.js` + tests, `Menu`, components, My Trips, banner, messages. Client PR after the server is live.

Group 5 audit items touched here: none found in `DashboardPage`/`TripCard` (the `<Link><Button/></Link>` item isn't in these files).

## 8. How to test

**Automated (server):**

- Folder routes: Free, unverified, Partner → `PLUS_REQUIRED`; Plus → create, rename, delete.
- Names: trimmed; empty → M73; 61 characters → M73a; exact duplicate (also with spaces around it) → M73b; the same name in another case → allowed; "unsorted" → M73c; rename to the same name in another case → allowed.
- Parallel creates of the same name → one succeeds.
- Delete a folder with trips → trips in Unsorted, none deleted; other users' folders untouched.
- Move: own trip and shared trip → filed; another user's folder ID → 404; trip the caller isn't in → 404; moving doesn't change `version`.
- A trip is in at most one of the caller's folders; two members file the same shared trip in different folders → each sees only their own.
- Leave, remove, delete trip → gone from the folder; re-add → Unsorted.
- Downgrade → folder routes refused, nothing deleted; upgrade → folders and filing back.
- Account deletion → the user's folders deleted.

**Manual (live site, test accounts Plus / Free / collaborator):**

1. Plus: create "Summer 2027" and "Weekend ideas"; move two own trips and one shared trip; check A–Z order and Unsorted.
2. Collapse a section, reload → still collapsed.
3. Try an empty name, 61 characters, an exact duplicate (refused), the same name in another case (allowed), "UNSORTED".
4. Delete a folder with trips → M76 → trips in Unsorted. Delete an empty folder → no prompt.
5. As the collaborator, check that the owner's folders are invisible and file the same trip in your own folder.
6. Delete a folder in tab A, move a trip into it in tab B → M75.
7. Downgrade (Stripe test clock) → one list, M27a + M30, no folder controls. Upgrade → folders back, a trip saved while on Free is in Unsorted.
8. Free account → New folder → M74 → upgrade → back on My Trips.
9. Mobile 375 px and 320 px: section headers, "⋯" menus, dialogs as sheets, long names.

## 9. Progress log ← what's done, what's left

- 2026-12-16 v1: spec drafted from brief 3.10, decisions A6/B12/C6 and architecture §1–§3, §8.3, §9.2. Proposed F1–F11, open Q1–Q4, new copy M68–M71.
- 2026-12-16 v2: answers Q1 a (sections), Q2 a (Plus label for Free), Q3 b (only exact duplicates refused; the existing index stays), Q4 a (My Trips only). F1–F11 agreed.
- 2026-12-16 v3: copy agreed as M68–M71.
- 2026-12-16 v4: ratings took M68–M72 and §6.17, so the folder messages are renumbered M73–M76 and go into architecture §6.18 (they weren't there yet). The trip card has no "⋯" menu today, so F12 settles it (Q5). Copied to `docs/features/folders.md` on `feature/folders`.
- 2026-12-16 v5: Q6 (M30 closes with M27a) and Q7 (shared trips stay filed while hidden) answered; architecture §2.3 and wandr-plus §5 aligned; §7.3 lists the [once Folders] criteria from wandr-plus.
- **Next:** implementation, server first.
