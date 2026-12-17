# Trip sharing

**Status:** done.
**Priority:** Protect (UC-2, Plan Stage 2 cut list)
**Risk level:** full
**Uses shared modules:** PLANS / can() / emailService

## 1. Goal

**For the user:** a trip is usually planned with other people. The owner should be able to bring friends into the plan in a few seconds (by email, as editors or viewers), or just send a read-only link to anyone. Everyone should always know who has access and what they can do, access must be easy to take away (remove, revoke, leave), and nobody should ever lose data or see more than they should.

**For the business:** sharing is the most visible Wandr Plus feature and the entry point to group chat, the shared AI assistant and the collaborative editing already specified. The public link brings new users in: a visitor who likes a trip has to register to save a copy. The frozen state after a downgrade is also a natural upgrade moment (M24).

## 2. Use cases

- **UC-2** "Share a trip": Normal Course 1.0, Alternative Courses 1.1–1.5, exceptions E1–E8.
- **UC-3** E1, E4 (removed from the chat, chat frozen); **UC-4** E1, E2, E4 (viewer, access lost, frozen editor).
- **Brief 3.4** Trip sharing; **3.3** (copies count as trips by hand).
- **Decisions** A1, A2, A5, A7 (stage 1 decisions).
- **architecture.md** §1.2–§1.3 (roles, link visitor), §2.2 (sharing frozen), §3.1 (8 members, one link per trip), §5 (sharing email, priority 2), §6.3 (M12–M23a), §6.7 ("A Wandr user", former-member labels), §9.2 (`members`, `formerMembers`, `shareLink`), §13 (`can()`: `view`, `share`, `removeMember`, `revokeLink`, `leave`, `copy`), §13.5 (public links), §15 (copies saved within plan limits), §16.2 (`tripShared`), §18 (`chat:removed`).
- **Related specs:** `trip-editing.md` (an editor whose role changes mid-edit), `wandr-plus.md` (P2: upgrading from Share returns to the sharing panel).

Already settled and **not** reopened here: collaborators are added at once, no accept step (A1); only verified users can be invited; at most 8 members including the owner; one public link per trip, a new link gets a new token (C5); the link page shows only title, dates, attractions and forecast (C16); only link visitors can copy (C17); a copy counts as a trip by hand; frozen sharing rules (A5, architecture §2.2); former members' chat labels (A7).

**Not built yet, not built here:** chat and Socket.IO, the AI assistant, folders and offline support (PWA). Criteria marked **[once Chat]**, **[once Socket.IO]** or **[once AI]** apply when that module exists; until then nothing in this feature may bypass it (S17).

**Picked up from other specs** (`[once Sharing]` in `wandr-plus.md`): "Upgrade to Wandr Plus" on M12 and M24; after upgrading from Share the sharing panel opens again (P2, UC-2 E1 3a); sharing unfreezes after re-upgrading without logging out; `SHARING_FROZEN` makes the client read `/me` again; the shared-trips count in M31a (account deletion) becomes real.

**Decisions for this spec (agreed 2026-12-15):**

| #  | Decision |
| -- | -------- |
| S1 | **One sharing panel** (dialog on desktop, full-screen sheet on mobile) opened by **"Share"** on the trip page, owner only. Two sections: **People** (members, invite form) and **Public link**. |
| S2 | **New invites default to Editor.** The point of inviting is to plan together; the owner can pick Viewer before adding or change it later. |
| S3 | **Role changes and removals send no email.** They reach the collaborator on their next request or page load, and live where an event already exists (e.g. `chat:removed`). Removal asks the owner to confirm; a role change doesn't. |
| S4 | **Re-adding a former member** (removed or left) is allowed. They are a normal member again: their old messages show under their name without the "(removed…)" / "(left…)" mark, and the trip gets the "New" badge again. |
| S5 | **A dead link looks the same whatever the reason** (revoked, never existed, trip deleted, owner's account deleted): one page, M60. It never says which. |
| S6 | **Revoking asks to confirm** (M59). Creating a link again gives a new address (C5); the old one never works again. |
| S7 | **The link page is not indexed** by search engines and sends no referrer (architecture §13.5). |
| S8 | **Invite email addresses are normalized exactly as at registration and login** (trimmed, lowercased, and the provider rules registration applies, e.g. Gmail dots and "+tags" dropped), so "Anna@Mail.com " finds anna@mail.com and "j.doe+trips@gmail.com" finds the account registered as jdoe@gmail.com. The owner sees the address as stored. |
| S9 | **Partners on the link page** see "Save a copy"; pressing it shows M18, so they learn why instead of wondering where the button is. |
| S10 | **A copy keeps the trip's dates as they are, even past ones** (Q1 a). The user changes them in edit mode, where past trips are editable anyway. Chosen over asking for new dates because it needs no extra date step on the link page, only one server exception: a copy may be saved with a start date in the past. |
| S11 | **Members see each other's names and roles only** (Q2 a). Only the owner sees collaborators' email addresses. |
| S12 | **A logged-in member who opens the public link sees the public page like anyone else** (Q3 b). No redirect, no membership check on that page. "Save a copy" is refused by the server (C17) and the page shows M61 with "Go to my trips". The owner can use the link to preview what visitors see. |
| S13 | **The link page shows the map** with the numbered attractions (Q4 a). Same data as the list; map tiles are browser calls outside quotaService. |
| S14 | **When the notification email isn't sent**, the owner is told in the success toast (M56a), so they can message the person themselves (Q5 a). |
| S15 | **A guest who presses "Save a copy"** logs in or registers and comes back to the link page (return address kept through Login ↔ Register). They then press "Save a copy" again; nothing saves automatically (Q6 b). |
| S16 | **Invites need no acceptance (A1) — risk accepted.** Any Plus user who knows a verified email can put a trip into that person's My Trips. The answer is "Leave trip" at any time (A2), the `trips` burst limiter (architecture §24 risk 8) and the per-owner invite limit (S21). Blocking users stays out of scope (§6). |
| S17 | **Chat, Socket.IO and the AI assistant are not built here.** Criteria that need them are marked **[once Chat]**, **[once Socket.IO]** or **[once AI]**; until then a removed member, a role change or a downgrade reaches open pages on their next request or page load. |
| S18 | **`formerMembers` is written now**, before chat exists: removing or leaving records the person's name and reason (`removed` / `left`, architecture §9.2), and re-adding clears their entry (S4). The chat labels then work as soon as chat is built. |
| S19 | **Email normalization stays as it is** (registration, login, forgot password); invites reuse it (S8). Changing it would be its own branch with a migration. |
| S20 | **The frozen panel is only for trips that are shared.** An owner without Plus whose trip has no collaborators and no link gets M12 (as any Free owner); with collaborators or a link, the frozen panel with M24. |
| S21 | **Invites have their own limit per owner account** (`BURST.invites` in `config/plans.js`: 20 per 15 minutes), on top of the `trips` limiter per IP. Over it: "Too many requests. Try again in 15 minutes." |

## 3. Acceptance criteria

**Opening the sharing panel**

- [ ] The owner sees **"Share"** on the trip page. Editors and viewers never do.
- [ ] A Free owner who selects "Share" sees M12 with **"Upgrade to Wandr Plus"** (plan picker); after paying, they return to the trip with the sharing panel open (wandr-plus P2, UC-2 E1 3a).
- [ ] A Plus owner sees the panel with the member list (owner first, then collaborators by date added), the count "[n] of 8 people" (8 from PLANS), the invite form and the link section.
- [ ] An owner whose Plus has ended and whose trip has collaborators or a link sees the panel **frozen** (UC-2 E8; with neither, M12 as above, S20): M24 with "Upgrade to Wandr Plus"; no invite form, no "Create link", role selectors disabled; **"Remove"** and **"Revoke link"** still work.
- [ ] Every panel action is checked on the server with `can()` (`share`, `removeMember`, `revokeLink`); the client only hides controls.

**Inviting (UC-2 1.0)**

- [ ] The owner enters an email, picks **Editor** (default, S2) or **Viewer**, and selects **"Add"**.
- [ ] The email is normalized as at login (S8). An invalid address is caught in the form with M57, before any request.
- [ ] On success the person is added at once with the chosen role, appears in the list, and the count goes up. The trip appears in their My Trips with **"New"** until they first open it. **[once Chat]** They are in the chat (A1).
- [ ] A notification email is sent (priority 2, through emailService): subject "[Owner name] shared "[Trip title]" with you", the dates, the role, and **"Open trip"**. An owner without a display name shows as "A Wandr user" (§6.7), never their email.
- [ ] The success toast is M56; if the email wasn't sent, M56a (S14).
- [ ] Refusals: no account M13; already a member (including the owner's own email) M14; 8 members M15; not verified M16; Partner M17. The form keeps the typed email so it can be corrected.
- [ ] The shared trip never counts against the collaborator's saved-trip limit, whatever their plan.
- [ ] Two invites at once can't take the trip over 8 members (architecture §13.3).
- [ ] "Add" is disabled while a request is running, so a double tap adds once.
- [ ] Over the per-owner invite limit (S21): "Too many requests. Try again in 15 minutes."; nobody is added.
- [ ] Re-adding a former member works as in S4.

**Changing roles and removing (UC-2 1.3)**

- [ ] The owner changes a collaborator's role with the role selector; it saves at once with the toast "Role updated". No email (S3).
- [ ] An editor changed to viewer loses edit access on their next request: an open edit gets M23 on saving (trip-editing spec); the trip page shows M23 on the next load.
- [ ] A viewer changed to editor sees "Edit" on the next load of the trip page.
- [ ] **"Remove"** asks to confirm (M58). After confirming, the person loses the trip at once, the trip leaves their My Trips, and their name is kept in `formerMembers` with `removed` (S18). **[once Chat]** They lose the chat too, and their messages stay marked "(removed from the trip)" (A7).
- [ ] A removed person with the trip page open gets M21 on their next request, then My Trips. **[once Socket.IO]** With the chat open, M22 and the chat closes.
- [ ] Removing works on a frozen trip.

**Collaborator side (UC-2 1.4, 1.5)**

- [ ] On My Trips, a shared trip's card shows the role ("Editor" / "Viewer") and "Shared by [owner name]", plus "New" until first opened.
- [ ] "Open trip" in the email goes to the trip page; if logged out, to Log in and then back (`next`, through `safeNext`). Opening it removes "New".
- [ ] Opening it while logged in to a different account, or after being removed: M20, with "You're logged in as [email]." and **"Go to my trips"**.
- [ ] The trip page shows a collaborator who shared it and their own role, and **"Leave trip"**.
- [ ] "Leave trip" asks M19 with **Leave** / **Cancel**; after leaving: My Trips, toast "You left the trip.", their name kept in `formerMembers` with `left` (S18); **[once Chat]** messages marked "(left the trip)". Works also on a frozen trip (A2).
- [ ] Every member sees the member list with names (or "A Wandr user") and roles, read-only. Only the owner sees email addresses; the server never sends them to anyone else (S11).

**Public link (UC-2 1.1, 1.2)**

- [ ] With no link, the section shows the hint and **"Create link"**. Creating it shows the address with **"Copy link"** and **"Revoke link"**.
- [ ] "Copy link" copies it and shows "Link copied"; if the clipboard isn't available, the address is selected with "Couldn't copy. Select the link and copy it."
- [ ] The owner can copy the existing link again at any time.
- [ ] "Revoke link" asks M59; after confirming, the old address shows M60 to everyone (S5), at once. A new link has a new address (C5).
- [ ] While the owner's Plus has ended, the existing link keeps working and can be revoked, but no new one can be created (M24).

**Link page (`/shared/[token]`; path confirmed in the technical plan)**

- [ ] Anyone can open it without logging in. It shows the title, dates, the ordered attractions, the forecast (C16) and the map with numbered markers (S13). No notes, members, chat, AI conversation, owner name or sharing controls.
- [ ] The forecast area behaves as on the trip page: loading, forecast, M36, M40, M40a.
- [ ] Opening it never counts as a search and calls no quota-limited service.
- [ ] A logged-in member (owner or collaborator) who opens it sees the same public page, with no redirect (S12).
- [ ] An invalid, revoked or deleted link shows M60, the same page for every reason (S5).

**Save a copy (UC-2 1.1 steps 5–7)**

- [ ] **"Save a copy"** is on the link page for everyone. Members who press it get M61 with **"Go to my trips"** (C17, S12); Partners get M18 (S9).
- [ ] A guest who presses it sees "Log in to save a copy" with **Log in** / **Register**. After logging in or registering (also via the Login ↔ Register links), they land back on the same link page and press "Save a copy" again; nothing is saved automatically (S15).
- [ ] Saving goes through the normal save with plan limits and counts as a trip by hand: unverified M9 (with "Resend verification email"); Free limits M4 / M5 / M8 with "Upgrade to Wandr Plus"; Plus at 100 M7.
- [ ] The copy holds exactly what the page shows (C16): title, destination, dates as they are, even past ones (S10), attractions in order. No notes, chat, AI conversation, members or link. It belongs to the visitor only, as a new trip.
- [ ] After saving: toast "Copy saved to My Trips" with **"Open"**. Saving twice makes two copies (each counts).
- [ ] If the link was revoked meanwhile, the copy fails with M60.

**Owner's Plus ends / comes back**

- [ ] On downgrade, architecture §2.2 "Shared trips" applies at once: members and roles kept, editors view only (M26), link working, panel frozen (M24). **[once Socket.IO]** Chat read-only (M25).
- [ ] On upgrade, sharing unfreezes without anyone logging out.

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| **Empty data:** no collaborators | The People section shows only the owner and "Add people to plan this trip together." |
| **Empty data:** trip with no attractions | Link page shows "No attractions yet."; a copy with 0 attractions is allowed. |
| **Invalid input:** malformed or empty email, over 254 characters | M57 under the field; no request. |
| **Owner invites their own email** | M14. |
| **Invitee has no display name** | Owner sees their email in the list; other members see "A Wandr user" (S11). |
| **Invitee's account is being deleted** | Treated as no account: M13. |
| **Invitee removed or left before** | Added again (S4). |
| **Two owner tabs add the 8th person at once** | One succeeds, the other gets M15. |
| **Network error** on any panel action | "Connection failed. Check your internet and try again."; the form keeps its values. |
| **Offline** | Panel buttons disabled with "You're offline."; link page map M39. |
| **Server error (5xx)** | M43. |
| **Trips burst limit** (invites, role changes, removals) or the per-owner invite limit (S21) | "Too many requests. Try again in 15 minutes." |
| **Public burst limit** on the link page or copy | "Too many requests. Try again in 15 minutes." |
| **Global budget: email used up** (priority 2 stops at 220) | The person is still added; no email; M56a (S14). The "New" badge is the notice (UC-2 E5). |
| **Provider down: Brevo** | Same as above. |
| **Provider down: forecast** on the link page | M36; the rest of the page and copying work. |
| **Plan limit: Free owner** | M12, upgrade. |
| **Plan limit: 8 members** | M15. Removing someone frees a place at once. |
| **Plan limit: visitor's copy over their limit** | M4 / M5 / M7 / M8; nothing saved. |
| **Plan limit: Free collaborator** | Full role rights. **[once AI]** AI input closed (M33), as in architecture §1.3. |
| **Plan downgraded while the panel is open** | The next invite, role change or "Create link" gets 403 `SHARING_FROZEN` → M24 and the panel switches to frozen. Remove and Revoke keep working. |
| **Owner's Plus ends while a collaborator edits** | M26 on save (trip-editing spec). |
| **Owner deletes the trip** | Members see M21 (M50a warned the owner); the link shows M60. |
| **Owner deletes their account** | Same as deleting each owned trip (architecture §9.5). |
| **Collaborator deletes their account** | Removed from the trip (not added to `formerMembers`); a place frees up. **[once Chat]** Their messages show "Deleted user". |
| **No access: not a member opens the trip URL** | M20, the same whether the trip exists or not. |
| **No access: editor or viewer calls a sharing action** | 403 `NOT_TRIP_OWNER` / `PLUS_REQUIRED`; the UI never offers it. |
| **No access: Partner** | Can open links; can't be invited (M17) or copy (M18, S9). |
| **Role changed to viewer during an edit** | M23 on save; the unsaved edit is lost (trip-editing spec). |
| **Removed during an edit** | M21 on save → My Trips. |
| **Link revoked while a visitor has it open** | Their next action (reload, copy) shows M60. |
| **Link opened by the owner or a collaborator** | Public page as for anyone (S12); "Save a copy" → M61. |
| **Guest closes the tab during login or registration** | Opening the link again shows the page; nothing was saved (S15). |
| **Guest registers but isn't verified yet** | Back on the link page, "Save a copy" → M9 with "Resend verification email". |
| **Copy of an AI trip** | The copy is a trip by hand (origin `copy`); no AI conversation is copied. |
| **Copy of a trip with past dates** | Saved with the same dates (S10); the forecast area shows M40a; the user can change the dates in edit mode. |
| **Copy from a frozen trip's link** | Allowed; the copy is an ordinary trip of the visitor. |
| **Very long title** (100 characters) | Cut with "…" on cards and in the panel header; full on the trip page and the link page. |
| **Mobile screen** (320–375 px) | Panel as a full-screen sheet; member rows put the email under the name; role selector and "Remove" stay reachable; touch targets ≥ 44 px; "Copy link" full width. Link page: same layout as the read-only trip page. |
| **Installed app (PWA)** | "Open trip" from the email may open the browser, not the app; it still works there. |

## 5. Interface and copy

### 5.1 Trip page

- Owner: **Share** next to Edit (in the "⋯" menu on mobile, with Delete trip).
- Collaborator: under the title, "Shared by [owner name] · Editor" (or "· Viewer"); **Leave trip** in the "⋯" menu.

### 5.2 Sharing panel (title **Share trip**, closed with **Close**)

**People**

- Count: "[n] of 8 people".
- Owner row: "[Owner name] (you)" · "Owner".
- Collaborator rows: name (or "A Wandr user"), email under it, role selector **Editor** / **Viewer**, **Remove**.
- Empty: "Add people to plan this trip together."
- Invite form: email field, label "Email", placeholder "name@example.com"; role selector (**Editor** pre-selected); **Add** ("Adding…" while waiting). Hint under the role: "Editors can change the trip. Viewers can only look and chat."

**Public link**

- Hint: "Anyone with the link can see the title, dates, attractions and forecast. They can't see notes, people or the chat."
- No link: **Create link**.
- Link exists: read-only field with the address · **Copy link** · **Revoke link**.

**Frozen** (owner's Plus ended): M24 at the top with **Upgrade to Wandr Plus**; invite form and "Create link" hidden; role selectors disabled; Remove and Revoke link active.

### 5.3 Link page

- Small label above the title: "Shared trip".
- Title, destination, dates, forecast, numbered attraction list and map (S13).
- **Save a copy**; for guests: "Log in to save a copy" — **Log in** / **Register**.
- Footer (guests only): "Plan your own trips with Wandr." — **Register**.

### 5.4 My Trips card (shared trip)

- "New" badge until first opened; "Shared by [owner name]"; role label "Editor" / "Viewer".

### 5.5 Notification email (`tripShared`, priority 2)

- Subject: [Owner name] shared "[Trip title]" with you
- Body: "[Owner name] added you to "[Trip title]" on Wandr as an editor." (or "as a viewer.") · "[start date] – [end date]" · button **Open trip** · small print "You can leave this trip at any time from the trip page."
- Titles and names are escaped; nobody's email address appears.

### 5.6 Messages

Reused word for word: M4, M5, M7, M8, M9, M12, M13, M14, M15, M16, M17, M18, M19, M20, M21, M22, M23, M24, M25, M26, M36, M39, M40, M40a, M43, "Upgrade to Wandr Plus", "Resend verification email", "A Wandr user", the former-member labels (§6.7), "No attractions yet.", "You're offline.", and from §6.10 "Connection failed. Check your internet and try again." and "Too many requests. Try again in 15 minutes."

New (agreed 2026-12-15; added to architecture §6.14, to `messages.js` with the code; M56 follows the last ID, M55):

| ID   | When | Text |
| ---- | ---- | ---- |
| M56  | Person added, email sent | Added. They'll find the trip in their My Trips. |
| M56a | Person added, email not sent (S14) | Added. We couldn't email them, but the trip is in their My Trips. |
| M57  | Invalid email in the invite form | Enter a valid email address |
| M58  | Remove confirmation | **Remove this person?** They'll lose access to the trip and its chat. — **Remove** / **Cancel** |
| M59  | Revoke confirmation | **Revoke this link?** Anyone with it will lose access. A new link will have a different address. — **Revoke link** / **Cancel** |
| M60  | Dead link (any reason, S5) | This link doesn't work anymore. Ask the person who shared it for a new one. |
| M61  | A member presses "Save a copy" on the link page (S12) | You're already in this trip, so you don't need a copy. — **Go to my trips** |
| —    | Under M20, logged in ([email] = the account's own address) | You're logged in as [email]. — **Go to my trips** |
| —    | Toasts | Role updated · Link copied · You left the trip. · Copy saved to My Trips — **Open** |
| —    | Clipboard failed | Couldn't copy. Select the link and copy it. |
| —    | Guest on the link page | Log in to save a copy |
| —    | Sharing panel texts | §5.2 |
| —    | Link page texts | §5.3 |
| —    | Trip page and card labels | Shared by [owner name] · Editor · Viewer · Owner · (you) |
| —    | Email texts | §5.5 |

## 6. Out of scope (what we are NOT doing now)

- Inviting people without a Wandr account (invite-to-register); pending invitations with accept/decline (A1).
- Transferring ownership; the owner leaving their own trip.
- Several links per trip, expiring or password-protected links, link view counts.
- Showing notes, members or chat on the link page; editing through a link.
- Blocking a user or refusing future invites (see the flagged risk in §2).
- Email notices for role changes, removals or a revoked link.
- A native share sheet (Web Share API) on mobile; "Copy link" only.
- More roles (e.g. commenter) or per-member permissions.
- Activity history ("who changed what").
- Folders and comparison of shared trips (their own features).

## 7. Technical plan

Delivered as one branch, two PRs: **server** first; **client** after the server is live on Render. No new dependency. No new index (`members.user` and the partial unique `shareLink.token` exist). No data migration: `formerMembers` defaults to `[]`.

### 7.1 What already exists

- `can()` has `share` (`SHARING_FROZEN` with collaborators or a link, else `PLUS_REQUIRED`; S20), `removeMember`, `revokeLink` (owner only, no plan check, so they work frozen), `leave` (`OWNER_CANNOT_LEAVE`) and `copy` (member `COPY_NOT_ALLOWED`, Partner before unverified; S9, S12). The table test covers them.
- Trip model: `members` (`role`, `addedAt`, `seenAt`, null = "New"), the 8-member cap, `shareLink` + unique partial index.
- `GET /public/trips/:token` (`optionalAuth`) and `POST …/copy` (`verifyJWT`, `can(copy)`, `tripService.create({ origin: 'copy' })`) under `publicTripLimiter`; `publicView` returns only the C16 fields.
- **Copy dates (S10) already work:** only the create-trip validator refuses a past start; `tripService.create` checks no dates. Only a test is needed.
- Account deletion already pulls the user from other people's trips without a `formerMembers` entry.
- Client: `errorMessage` already maps `SHARING_FROZEN` (M24), `INVITEE_NOT_FOUND` (M13), `ALREADY_MEMBER` (M14), `MEMBER_LIMIT` (M15), `INVITEE_UNVERIFIED` (M16), `INVITEE_PARTNER` (M17). Login ↔ Register already carry `?next=` (`withNext`), and `useAuthSubmit` returns through `safeNext` (S15).

### 7.2 Server

**Model (`models/Trip.js`).** Add `formerMembers: [{ user, name (≤ 60, null = "A Wandr user"), reason: 'removed'|'left', at }]`, capped at 50 (architecture §9.2).

**Routes (`routes/trip.routes.js`, behind `tripLimiter` → `verifyJWT` as today; paths from architecture §12):**

| Route | Access | Does |
| ----- | ------ | ---- |
| `POST /trips/:id/members` `{ email, role }` | `share` + `inviteLimiter` | Invite (below). 201 `{ member, emailSent }` |
| `PATCH /trips/:id/members/:userId` `{ role }` | `share` | `members.$.role`, only on a non-owner entry; 404 `MEMBER_NOT_FOUND` otherwise. 200 `{ member }` |
| `DELETE /trips/:id/members/:userId` | `removeMember` | Remove → `formerMembers` `removed`. 204 |
| `POST /trips/:id/leave` | `leave` | Same with `left`. 204 |
| `POST /trips/:id/link` | `share` | Creates the link if there is none, else returns the existing one. 200 `{ link: { token, createdAt } }` |
| `DELETE /trips/:id/link` | `revokeLink` | `shareLink: null`. 204 |

Validators: `email` with the same chain as login (`isEmail().normalizeEmail()`, ≤ 254; S8, S19), `role` ∈ `editor`/`viewer`, `userId` a Mongo id. Membership changes don't bump `version`: they don't touch the fields an edit sends.

**`services/sharingService.js`** (added to the Trip-model allow list in `test/tripModelGuard.test.js` and architecture §13.3):

- **Invite:** find the user by the normalized email with `deletingAt: null` → none: 404 `INVITEE_NOT_FOUND` (M13, also for an account being deleted). Partner → 409 `INVITEE_PARTNER`; unverified → 409 `INVITEE_UNVERIFIED`. Then one conditional update (architecture §13.3): `{ _id, 'members.user': { $ne: invitee }, 'members.7': { $exists: false } }` → `$push` the member (`seenAt: null`, so "New") and `$pull` their `formerMembers` entry (S4). Nothing changed → reload: already in → 409 `ALREADY_MEMBER` (covers the owner's own email), full → 409 `MEMBER_LIMIT`, trip gone → 404. Then `emailService.send({ priority: 2, template: 'tripShared', … })`; `emailSent` = its `sent` (S14). A refused email never undoes the invite.
- **Remove / leave:** one pipeline update that drops the member (never the owner), drops an older `formerMembers` entry for the same user, appends the new one with the user's current `displayName`, and keeps the last 50. No match → 404 (already gone).
- **Link:** token = 32 random bytes, base64url (architecture §13.5), set only where `shareLink` is null, so two tabs get the same link. Revoking clears it; the next link has a new token (C5).
- **[once Socket.IO]** remove, leave: `socketsLeave` + `chat:removed` here, the one place membership shrinks.

**Rate limit.** `inviteLimiter` in `middleware/rateLimit.js`, after `verifyJWT`, keyed `u:<id>` like `billingLimiter`, numbers in `BURST.invites` (`{ limit: 20, windowMs: 15 min }`, S21), message "Too many requests. Try again in 15 minutes.".

**Email (`emails/tripShared.js`).** `({ ownerName, title, startDate, endDate, role, link }) → { subject, text, html }` with the §5.5 texts; names and titles escaped with `escapeHtml`, owner without a name → "A Wandr user", no address anywhere. `link` = `<CLIENT_ORIGIN first entry>/trips/<id>`, as the verification link is built. Registered in `emails/index.js`.

**Trip responses (S11).** Today `GET /trips/:id`, `PATCH /trips/:id` and `GET /trips` send the raw document, so every member gets the other members' IDs and the link token. Replace that with one view in `tripService`:

- `GET /trips/:id`: the trip without `user`, `members`, `formerMembers`, `shareLink`, plus `members: [{ userId, name, role, addedAt, email? }]` (owner first, then by `addedAt`; `email` only when the caller is the owner), `ownerName`, `link` (owner only), and `access` gains `canShare`, `shareDeniedCode` (M12 / M24 / null) and `canLeave`. Opening it clears the caller's `seenAt` with a conditional update ("New" goes, S4).
- `GET /trips`: each trip with `role`, `isNew` (`seenAt` null), `memberCount` (for M50a), `ownerName` for shared ones; no members or link. The deployed client reads `members.length` for M50a; until the client PR switches to `memberCount` it counts 0 collaborators, which is harmless because nobody can be invited before the client ships.
- Names come from one `User.find({ _id: { $in } }).select('displayName email')` in `services/tripView.js`.

**`/me`.** `trips.sharedOwned` = owned trips with more than one member, for M31a (`client/src/lib/account.js`).

**Public routes.** No change in behaviour. A dead link stays 404 `TRIP_NOT_FOUND` for every reason (S5); the client maps it to M60 on the link page.

### 7.3 Client

- **`lib/messages.js`:** M56–M61 and the §6.14 texts; `errorMessage` context `on: 'sharedTrip'` maps `TRIP_NOT_FOUND` → M60, `COPY_NOT_ALLOWED` → M61, `PARTNER_NO_TRIPS` → M18, `EMAIL_NOT_VERIFIED` → M9; `MEMBER_NOT_FOUND` → M43 (the panel reloads).
- **`lib/billing.js`:** `SHARING_FROZEN` into `PLAN_CHANGE_CODES`. **`lib/account.js`:** `SHARED_TRIPS` → `/me` `trips.sharedOwned`.
- **`lib/sharing.js`** (pure, tested): `panelState(access)` → `upgrade` | `frozen` | `open`; `inviteError(email)` → M57 or null (trim, ≤ 254, `lib/email.js#EMAIL_RE`); `memberLabel(member)` ("A Wandr user", "(you)"); `shareUrl(token)` = `window.location.origin + /shared/<token>`.
- **`api/sharing.js`:** the six trip routes plus `getSharedTrip(token)` and `copySharedTrip(token)`.
- **`components/sharing/`:** `SharePanel` (`ui/Dialog`, full-screen below `sm`; People + Public link; frozen state per §5.2 with `UpgradeButton` on M24 / M12), `MemberRow` (role `<select>`, Remove → `ui/ConfirmDialog` M58), `InviteForm` (keeps the email on any error, disabled while sending and offline), `LinkSection` (Create / Copy / Revoke with M59; clipboard fallback selects the field). Each action re-fetches the trip, so the list and count come from the server.
- **`pages/TripPage.jsx`:** owner: **Share** (opens the panel; `?share=1` in the URL, so `UpgradeButton`'s return address reopens it after Checkout, P2); a "⋯" menu below `sm` holding Share and Delete trip. Collaborator: "Shared by [owner name] · Editor/Viewer", the read-only member list, **Leave trip** (M19) → My Trips with the toast in router state.
- **`components/trips/TripCard.jsx`:** "New", "Shared by …", the role label (§5.4).
- **`pages/SharedTripPage.jsx`** at `/shared/:token` (public, in `router.jsx`): `useFetch(getSharedTrip)`; the read-only trip view (`lib/tripView.js`), the forecast through `api/weather.js` (browser call, no quota, S13) with `WeatherAttribution`, `TripMap` with `numbered`. **Save a copy**: guest → "Log in to save a copy" with Log in / Register links carrying `?next=/shared/<token>` (S15); logged in → `copySharedTrip`, then the toast "Copy saved to My Trips" with **Open**.
- **`components/ui/Toast.jsx`:** an optional action (`{ label, to }`) for "Open".
- **`vercel.json`:** headers for `/shared/(.*)`: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` (S7).
- **[once Socket.IO]** the open trip page and chat react to `chat:removed` / `trip:updated` instead of the next request.

### 7.4 Tests

- **Server:** `test/api.sharing.test.js` (every row of §8 "Automated" for invite, role, remove, leave, link; parallel invites for the 8th place; email budget used up and Brevo stubbed refusing → `emailSent: false`; the invite limit with its real numbers), `test/api.publicTrips.test.js` extended (copy cases, S10 past dates, member → `COPY_NOT_ALLOWED`), S11 and "New" cleared on open in `test/api.sharing.test.js`; `api.me` and `api.tripEditing` updated for `sharedOwned` and the new `access` fields, `test/tripSharedEmail.test.js` (escaping, "A Wandr user", viewer text). `test/can.table.test.js` unchanged.
- **Client:** `test/sharing.test.js` (`lib/sharing.js`), `test/messages.test.js` picks up §6.14 by itself.

## 8. How to test

**Automated (server, email stubbed):**

- Every sharing route and the copy route call the right `can()` action (the table test covers `can()` itself).
- Invite: verified Free invitee → added, "New", email sent; unknown → M13; member or own email → M14; 8 members → M15; unverified → M16; Partner → M17; mixed-case and spaced email → found, Gmail address with dots and a "+tag" → found (S8); over the per-owner invite limit → 429, nobody added (S21); parallel invites for the 8th place → one M15.
- Email budget used up → added, no email, response says so.
- Free owner → M12; downgraded owner of an unshared trip → M12 (S20); downgraded owner of a shared trip → invite, role change, create link → M24; remove and revoke → allowed.
- Remove → access gone, `formerMembers` entry `removed`; leave → entry `left`; leave on a frozen trip → allowed; owner can't leave.
- Re-add after leave → normal member, `formerMembers` entry gone, "New" again (S4).
- Link: create → address; revoke → old address M60; create again → different address; the public response holds only the C16 fields.
- Copy: guest → login required; unverified → M9; Partner → M18; member → `COPY_NOT_ALLOWED` (M61); Free at 2 by hand → M4 / M5; success → counts as by hand, no notes, members or link copied; a trip with a past start date → copied with the same dates (S10); a new trip by hand with a past start → still refused.
- Trip response for an editor or viewer contains no email addresses of other members (S11).

**Manual (live site, test accounts Plus / Editor / Viewer / Free / guest):**

1. Plus owner shares with Editor (Free) and Viewer (Free): both see the trip with "New", get the email, open it from the email.
2. Change Editor → Viewer while they're editing → M23 on save. Remove the Viewer while their trip page is open → M21 on their next action. **[once Socket.IO]** Remove while their chat is open → M22.
3. Viewer leaves → My Trips; re-add → normal member with "New". **[once Chat]** "(left the trip)" in the chat, then the normal name after re-adding.
4. Add people up to 8 → M15 on the 9th; remove one → adding works again.
5. Create link → open in a private window as guest → Save a copy → Register → back on the link page → Save a copy → M9 → verify → Save a copy → saved, counts as by hand. As the owner, open the link → public page; Save a copy → M61. Revoke → the private window shows M60. Create again → new address.
6. Free owner → Share → M12 → upgrade → back in the panel.
7. Downgrade the owner (Stripe test clock): panel frozen with M24, link still opens, remove and revoke work, editor sees M26 (**[once Socket.IO]** chat M25). Re-upgrade → all back.
8. Link page for a trip with past dates and one more than 7 days ahead → M40a / M40.
9. Mobile 375 px and 320 px: panel sheet, member rows, Copy link, link page.

## 9. Progress log ← what's done, what's left

- 2026-12-15: spec drafted from UC-2, brief 3.4 and architecture §1–§2, §6.3, §13.
- 2026-12-15 server: §7.2 built (`sharingService`, `tripView`, sharing routes, `inviteLimiter`, `tripShared` email, `formerMembers`, `/me` `sharedOwned`); 549 server tests pass.
- 2026-12-15 client: §7.3 built (`components/sharing/`, `pages/SharedTripPage.jsx` at `/shared/:token`, `lib/sharing.js`, Share / Leave trip / People on the trip page, card labels, Toast action, `vercel.json` headers). The forecast area, numbered attraction list and forecast fetch moved to `components/trips/ForecastArea`, `AttractionList` and `hooks/useTripForecast` for both pages. Added **Close** for the panel (architecture §6.14). The mobile "⋯" menu is not built: the header buttons wrap instead. 214 client tests pass.
- 2026-12-16: the **[once Chat]** / **[once Socket.IO]** criteria are built by `feature/group-chat`: new members are in the chat at once, remove/leave send `chat:removed` (M22 on the open page), former members' labels, "Deleted user" after account deletion, chat read-only on downgrade (M25).
- 2026-12-16: still waiting: **[once AI]** (AI input closed for a Free collaborator, M33). The mobile "⋯" menu (§5.1) is still not built (with PWA).
- 2026-12-16: the **[once AI]** criterion is built by `feature/ai-assistant`: a Free collaborator's AI input is closed with M33 (with **Upgrade to Wandr Plus** for an editor).
- 2026-12-17: the mobile "⋯" menu (§5.1) is built by `feature/pwa`: below `sm` the trip page shows **Edit** (and **Plan with AI**) as buttons and puts **Share**, **Delete trip** and **Leave trip** in `ui/Menu`; offline these are disabled with "You're offline.".
