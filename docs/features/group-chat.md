# Group chat

**Status:** done.
**Priority:** Protect (UC-3, Plan Stage 2 cut list)
**Risk level:** full
**Uses shared modules:** PLANS (`LIMITS.chatMessageMaxChars`, `LIMITS.chatCounterFromChars`, the owner's plan) / can() (`readChat`, `sendChat`). Not quotaService (Socket.IO uses no provider quota, architecture §4) and not emailService (no chat emails).

## 1. Goal

**For the user:** people planning a trip together need one place to agree on things ("Saturday looks rainy, museum instead?") without leaving Wandr for WhatsApp. Messages should arrive instantly, never get lost (even when the connection drops or the server restarts), and everyone should see at a glance when something new was said. It must always be clear who wrote what, also after someone left, was removed or deleted their account.

**For the business:** chat turns sharing into a group activity and keeps the conversation next to the plan, so people come back to Wandr. Writing needs the owner's Plus, so a frozen chat after a downgrade is a strong upgrade moment for the owner (M25 + upgrade), and the Chat tab on an unshared trip shows Free owners what sharing gives them (M12 + upgrade). Forecast alerts show up in the chat as system messages, which makes Plus alerts visible to the whole group.

## 2. Use cases

- **UC-3** "Group chat": Normal Course 1.0, Alternative Courses 1.1 (connection drops), 1.2 (unread counter), exceptions E1–E4.
- **Brief 3.14** Trip group chat; **3.12** (forecast alert system messages).
- **Decisions** A5 (chat read-only when the owner's Plus ends), A7 (former members' labels), B11 (forecast system messages).
- **architecture.md** §1.2–§1.3 (who can read and send), §2.2 (chat read-only after downgrade), §3.2 (1,000 characters), §4 (Socket.IO row), §6.7 (chat texts), §9.2 (`Message`, `members`, `formerMembers`), §9.5 (account deletion → "Deleted user"), §12 (`socketConnect`, `chatSend`), §13 (`can()`), §18 (Socket.IO events), §20.2 (system messages), §21 (`NAME_REQUIRED`, `CHAT_READ_ONLY`).
- **Related specs:** `trip-sharing.md` (S3 removal, S4 re-add, S11 names only, M58), `wandr-plus.md` (upgrade from M25 returns to the chat; open chats switch live), `trip-editing.md` (`trip:updated`, `trip:deleted`, M47).

Already settled and **not** reopened here: chat per trip, members only, checked on the server for every message; any member can read and send, viewers included, whatever their own plan; sending needs the **owner** to have Plus, otherwise read-only for everyone with history kept (A5); 1,000 characters; former members' labels and "Deleted user" (A7); a name is required before the first message (architecture §18); missed messages are reloaded after reconnecting; unread counters on My Trips, shared trips only, capped at 99; an admin can't read chats (C3); no Partner is ever a member (C2).

**Not built yet, not built here:** the AI assistant, forecast alerts and offline support (PWA). Criteria marked **[once AI]**, **[once Alerts]** or **[once PWA]** apply when that module exists; until then nothing in this feature may bypass it. This feature builds Socket.IO, so the **[once Socket.IO]** and **[once Chat]** criteria of earlier specs are done here (§3 "Waiting criteria from earlier specs").

**Decisions (agreed 2026-12-15):**

| #   | Decision |
| --- | -------- |
| G1  | **Chat is a tab on the trip page** (UC-3 step 1): **Plan · Chat** (**[once AI]** · Assistant), on desktop and mobile. Opening a trip lands on Plan. The tab is in the URL (`?tab=chat`), so a reload, a shared address and the return from Checkout open the chat. |
| G2  | **Plain text only.** No formatting, images, files, reactions, replies or mentions. Line breaks are kept. Text is shown as text, never as HTML (NFR-S5). Emoji typed by the user are just characters. The one exception is links (G14). |
| G3  | **Desktop: Enter sends, Shift+Enter adds a line. Touch screens: Enter adds a line, the Send button sends.** Leading and trailing spaces are trimmed; an empty or spaces-only message can't be sent (Send disabled). |
| G4  | **The chat opens at the newest message, or at the first unread one.** With unread messages, a "New messages" divider marks the first one and the chat opens there, also when it is older than the newest 50. Scrolling up loads older messages in pages of 50, scrolling down loads newer ones. |
| G5  | **A new message never yanks the view.** At the bottom: it scrolls into view. Scrolled up: a "[n] new messages" button appears; pressing it jumps to the bottom. |
| G6  | **Own messages appear at once** as "Sending…", then turn normal when the server confirms. A failed one shows "Not sent" with **Retry** (same `clientId`, so a retry never duplicates it, UC-3 E2). |
| G7  | **Times are in the device's own time zone** (members can be in different countries). Day separators: "Today", "Yesterday", then "Mon, Dec 14" (en-US like the rest of Wandr, with the year if not this year). This is the one place Wandr doesn't use Warsaw time: it is not a limit reset. |
| G8  | **Read = seen.** A message counts as read when the Chat tab is open, the page is visible and the message has been scrolled into view (or **[n] new messages** was pressed). Messages that arrive while the page is hidden, another tab of the trip page is open or the user is scrolled up stay unread. |
| G9  | **Unread counter in two places:** the My Trips card ("[n] new", capped "99+") and the Chat tab label on the trip page. Own messages never count; forecast system messages do. A new or re-added member starts at 0: only messages after they were added count. |
| G10 | **No chat notifications outside Wandr:** no email (no budget for it, architecture §5), no push (push is only for forecast alerts), no browser sound. |
| G11 | **While disconnected, the draft is kept and Send is disabled** with "Reconnecting…". After reconnecting, missed messages load and Send works again. The draft also survives switching tabs of the trip page (not a reload). |
| G12 | **Burst limit (10 messages / 10 s, architecture §12) gets its own message** (M62), not the generic 15-minute text, because it clears in seconds. |
| G13 | **Every trip has the Chat tab** (Q1). With no collaborators: a Plus owner sees "Share this trip to chat with the people you plan it with." with **Share**; a Free owner sees M12 with **Upgrade to Wandr Plus**. Old messages, if any, stay above. |
| G14 | **Whole history for every member** (Q2): a new or re-added member sees the messages from before they joined; they don't count as unread (G9). |
| G15 | **No editing or deleting messages** (Q3). |
| G16 | **Links are clickable** (Q4): only `http://` and `https://` addresses, opened in a new tab with no referrer. |
| G17 | **My Trips counters update on page load and when the browser tab comes back into focus** (Q5). The Chat tab label on the trip page is live. |
| G18 | **Cancel on the name prompt** (Q6): the user can read; the input is replaced by **Add your name to write**, which opens the prompt again. |
| G19 | **Editing and the chat:** switching from Plan (in edit mode) to Chat and back keeps the unsaved edit; leaving the trip page still asks M48a. |
| G20 | **Losing access shows M22 on every tab** of the trip page, then My Trips. |
| G21 | **More than 5 open connections:** the oldest stops and shows M64 with **Reload**; it doesn't reconnect by itself (otherwise two tabs would keep pushing each other out). |
| G22 | **The owner's plan reaches open chats live** (`chat:state`), both ways: read-only on downgrade, writable on upgrade. |

## 3. Acceptance criteria

**Opening the chat (UC-3 1.0 steps 1–5)**

- [ ] Every member (owner, editor, viewer) sees the **Chat** tab on every trip they can open (G13). Link visitors, Partners and admins never reach a chat (architecture §1.3, C3).
- [ ] Opening the tab checks `can(readChat)` on the server (REST history and `chat:join`). A non-member gets M20 and no messages, the same whether the trip exists or not.
- [ ] Without unread messages, the newest 50 load, oldest at the top, newest at the bottom. With unread messages, the chat opens at the "New messages" divider above the first unread one, also when there are more than 50 unread (G4).
- [ ] Scrolling to the top loads the previous 50 until the first message; then "Start of the chat" is shown. When the chat opened at the divider, scrolling down loads the newer ones.
- [ ] Messages scrolled into view while the page is visible are marked read (G8); the Chat tab label and, on its next load, the My Trips card show the rest.
- [ ] Each message shows the sender's name, the text and the time (G7). Consecutive messages from the same sender within 5 minutes are grouped under one name. Own messages are aligned right without a name.
- [ ] Names follow architecture §6.7: current members by their display name ("A Wandr user" if they removed it); former members as "[Name] (removed from the trip)" / "[Name] (left the trip)", with the name they had when they left ("A Wandr user" if they had none); deleted accounts as "Deleted user"; a sender who is neither a member nor in `formerMembers` any more (pushed out of the 50-entry list) as "A Wandr user".
- [ ] Links (G16) open in a new tab with no referrer; any other text stays text.
- [ ] **[once Alerts]** Forecast system messages (B11) show centred, without a sender, with a weather icon.

**Trip with no collaborators (G13)**

- [ ] Plus owner: "Share this trip to chat with the people you plan it with." with **Share**, which opens the sharing panel (`?share=1`).
- [ ] Free owner: M12 with **Upgrade to Wandr Plus** (`UpgradeButton`; unverified → M11 as everywhere).
- [ ] Earlier messages (everyone else left or was removed) stay readable above it.
- [ ] No unread counter on the card or the tab.

**Name before the first message (architecture §18)**

- [ ] A user without a display name who opens a chat they can write in sees the §6.7 prompt; **Save** stores the name (`PATCH /account`) and they can write at once.
- [ ] **Cancel** (G18): they can read; the input is replaced by **Add your name to write**, which opens the prompt again.
- [ ] A send from a user without a name is refused by the server (`NAME_REQUIRED`) and the prompt opens; the text stays in the input. This also applies after a member cleared their name in account settings.

**Sending (UC-3 steps 6–9)**

- [ ] The input has the placeholder "Write a message…" and a **Send** button (G3).
- [ ] From 900 characters, a counter "[n] / 1,000" shows under the input; over 1,000, Send is disabled, the counter turns red and the input shows "Messages can be up to 1,000 characters" (UC-3 E3). Both numbers come from `/me` `plan.fixed`, not from the client code.
- [ ] The client and the server count the same way: the trimmed text's UTF-16 length (an emoji can count as 2).
- [ ] The server checks for every message: token valid and not expired, user reloaded, has a name, `can(sendChat)`, length 1–1,000 after trimming, UUID `clientId`, burst limit (architecture §18).
- [ ] On success, every member with the trip page open gets the message at once (UC-3 step 9), including the sender's other tabs and devices, with no duplicates.
- [ ] A message that isn't stored shows "Not sent" with **Retry** (G6); Retry never creates a second copy.
- [ ] Sending fast: after 10 messages in 10 seconds, the next one shows M62 and stays in the input.
- [ ] Members with the trip page open on another tab see the Chat label count up; members elsewhere see it on My Trips (UC-3 1.2, G8, G9, G17).

**Connection (UC-3 1.1)**

- [ ] When the connection drops (user's network or a server restart), a bar shows "Reconnecting…"; Send is disabled and the draft kept (G11).
- [ ] When it returns, the chat rejoins and loads every message sent meanwhile, in order, without duplicates, however many there were; the bar disappears.
- [ ] A message sent just before the drop and confirmed by the server isn't shown twice; one never confirmed shows "Not sent" with Retry.
- [ ] A sixth connection for the same user stops the oldest one, which shows M64 with **Reload** and doesn't reconnect by itself (G21).

**Read-only chat (UC-3 E4, A5)**

- [ ] When the trip owner isn't on Plus, every member sees the history and M25 in place of the input. Sends are refused on the server (`CHAT_READ_ONLY`).
- [ ] The owner also sees **Upgrade to Wandr Plus** (`UpgradeButton`); after paying they come back to the chat (`?tab=chat`), now writable (wandr-plus spec).
- [ ] If the owner's plan changes while the chat is open, it switches to read-only or back without a reload (`chat:state`, G22). A message being typed stays in the input.
- [ ] A collaborator's own plan never matters: a Free viewer in a Plus owner's trip can write.

**Losing access (UC-3 E1)**

- [ ] Removed while the trip page is open, on any tab: M22, then My Trips; the trip leaves their My Trips (G20). Their messages stay, marked "(removed from the trip)".
- [ ] Leaving: the same, marked "(left the trip)" (trip-sharing spec).
- [ ] Trip deleted by the owner while the trip page is open: M21 → My Trips.
- [ ] Re-added (S4): their name appears without the mark again; they see the whole history (G14), with an unread count of 0.

**Unread counters (UC-3 1.2, brief 3.14)**

- [ ] My Trips: a shared trip with unread messages shows "[n] new" on its card ("99+" above 99), next to the sharing spec's "New" badge. Updated on page load and when the browser tab comes back into focus (G17).
- [ ] Trip page: the Chat tab label shows "Chat · [n]" live while the user is on another tab of the trip page.
- [ ] Trips that aren't shared never show a counter.

**Waiting criteria from earlier specs (DoD)**

- [ ] trip-editing: members **not** in edit mode get the new version automatically on `trip:updated`; a member in edit mode sees M47 when another member saves; `trip:deleted` → M21 → My Trips for every member with the trip open, also while editing; deleting a trip deletes its messages in the same path as the trip (`tripService.remove`, `removeAllOwned`).
- [ ] trip-sharing: an added member is in the chat at once, with no accept step; remove and leave send `chat:removed` (M22) and take the user's sockets out of the room; a downgrade turns the chat read-only (M25).
- [ ] wandr-plus: collaborators' open chats switch on the owner's upgrade or downgrade (`chat:state`, G22); `CHAT_READ_ONLY` makes the client read `/me` again like the other plan codes.
- [ ] wandr-plus (downgrade while editing): on `chat:state` the open trip page also reads the trip again, so an editor sees M26 and loses **Edit** at once (an unsaved edit gets M26 instead of a refused save), and gets it back on upgrade.
- [ ] account settings: deleting an account emits `trip:deleted` for owned trips and `chat:removed` for shared ones, deletes the owned trips' messages and sets `sender: null` on the user's messages elsewhere ("Deleted user", architecture §9.5).

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| **Empty data:** shared trip, no messages yet | "No messages yet. Start the conversation." above the input. |
| **Empty data:** trip with no collaborators | G13: Share (Plus owner) or M12 + Upgrade (Free owner). |
| **Empty data:** everyone else left | History stays; the owner sees the G13 state below the old messages. |
| **Invalid input:** empty or only spaces | Send disabled; nothing sent. |
| **Invalid input:** over 1,000 characters (pasted) | Text kept, counter red, "Messages can be up to 1,000 characters", Send disabled. The server refuses it too (400 `VALIDATION_ERROR`). |
| **Invalid input:** text that looks like HTML or a script | Shown exactly as typed, as text (G2). |
| **Invalid input:** `javascript:` or other non-http(s) "links" | Plain text, never a link (G16). |
| **Invalid input:** very long word or URL with no spaces | Wraps inside the bubble; never widens the page. |
| **Network error** loading the history | M63 with **Try again**; the rest of the trip page works. |
| **Offline** | "Reconnecting…" bar, Send disabled, draft kept (G11). History already loaded stays readable. |
| **Server restart (Render deploy)** | As a dropped connection; missed messages load after reconnecting (architecture §24 risk 7). |
| **More than 200 messages missed** while disconnected | The client keeps asking for the next 200 until there are no more, so nothing between the old and new messages is skipped. |
| **More than 50 unread** when opening | Opens at the first unread (G4); older and newer load by scrolling. |
| **Server error (5xx)** on send | "Not sent" + Retry. |
| **Server error (5xx)** on history | M63. |
| **Burst limit:** 10 messages in 10 s | M62; text kept. |
| **Burst limit:** too many connections (`socketConnect`, 20/min per IP) | Treated as disconnected: "Reconnecting…", then retries. |
| **Token expired** while the chat is open | The client checks `/auth/me`; if the session really ended, the normal logout to Log in, then back to the trip (`next`). |
| **Same user in two tabs or devices** | Both show every message once; reading in one clears the counter for both (on the next load of the other). |
| **Same user, six open connections** | The oldest shows M64 with **Reload** (G21). |
| **Two members send at the same moment** | Both shown in the order the server stored them, the same for everyone. |
| **No access:** not a member opens the chat (URL, old tab) | M20, the same whether the trip exists or not. |
| **No access:** removed while typing | M22 at once (G20); the typed text is lost. |
| **No access:** editor changed to viewer | Nothing changes in the chat (viewers can write). |
| **No access:** Partner, admin, link visitor | Never see a chat (C2, C3, C16). |
| **Editing the trip, then opening Chat** | The edit is kept; back on Plan it is still there (G19). A save by someone else shows M47 as on the Plan tab. |
| **Plan limit** | No per-plan chat limit (no message count, no history limit). Only the owner's plan decides read-only. |
| **Plan downgraded:** owner's Plus ends | All the owner's shared trips: chat read-only for everyone, M25, history kept (architecture §2.2). Open chats switch at once (G22). |
| **Plan downgraded:** owner cancels, period not over | Nothing changes until Stripe ends the subscription (architecture §2.1). |
| **Plan downgraded:** payment failing, Stripe retrying | Still Plus; chat works (architecture §2.1). |
| **Plan downgraded:** collaborator's own Plus ends | Nothing changes in other people's trips (architecture §2.3). |
| **Owner upgrades again** | Chat writable again for everyone, history intact; open chats switch without reload. |
| **Global daily budget used up** | Not applicable: chat uses no provider budget. Forecast system messages depend only on the alert job (architecture §20.2). |
| **[once Alerts]** Forecast alert while chat is read-only | Not possible: alerts stop when the owner's Plus ends (architecture §2.2). |
| **Member deletes their account** | Messages stay as "Deleted user"; they leave the member list. |
| **Owner deletes their account** | Every owned trip and its chat is deleted; open trip pages get M21. |
| **Current member changes their display name** | All their messages, old ones included, show the new name. |
| **Former member changes their display name** | Their messages keep the name they had when they left or were removed. |
| **More than 50 former members** | The oldest entries drop out of `formerMembers`; their messages show "A Wandr user". |
| **Very many messages in one trip** | No limit; paging keeps loading light. Storage risk accepted (architecture §9.3). |
| **Mobile screen** (320–375 px) | Chat fills the tab; input fixed at the bottom and stays above the on-screen keyboard; bubbles up to 85% wide; Send ≥ 44 px; the "[n] new messages" button sits above the input. |
| **[once PWA]** Installed app | Works the same; coming back to the app after a while counts as a reconnect (missed messages load). |
| **Screen readers** | New messages from others are announced politely (one at a time, not the whole history); Send and Retry have accessible names. |

## 5. Interface and copy

### 5.1 Trip page

- Tabs: **Plan** · **Chat** (**[once AI]** · **Assistant**, named by the AI spec). Chat label with unread: "Chat · [n]". `?tab=chat` selects the chat.
- On mobile the tabs sit under the trip header and stay visible while scrolling.

### 5.2 Chat tab

- Message list (G4, G5), day separators (G7), "New messages" divider, "Start of the chat" at the very top.
- Own message: right-aligned bubble, time, "Sending…" or "Not sent · **Retry**" under it.
- Others: left-aligned, name above the first message of a group, time.
- **[once Alerts]** System message: centred, icon, the text (e.g. "Forecast update: rain is now expected on Sat, Dec 14.", en-US like G7), time.
- Input: placeholder "Write a message…", **Send**, counter from 900 characters.
- Jump button when scrolled up: "[n] new messages".
- Connection bar: "Reconnecting…".
- Read-only: M25 instead of the input; owner also **Upgrade to Wandr Plus**.
- Without a name (G18): **Add your name to write** instead of the input.
- No collaborators (G13): the Share or M12 + Upgrade block instead of the input.
- Too many connections (G21): M64 with **Reload** instead of the input.

### 5.3 My Trips card (shared trip)

- "[n] new" chat badge, "99+" above 99, next to the "New" trip badge from the sharing spec.

### 5.4 Messages

Reused word for word: M11, M12, M20, M21, M22, M25, M47, "Upgrade to Wandr Plus", "Share", from §6.7 "Messages can be up to 1,000 characters", "Not sent" (with **Retry**), "Reconnecting…", the forecast system text, the former-member labels and "Deleted user", the name prompt ("Add your name so others in this trip know who's writing." — [Name] field, **Save** / **Cancel**), "A Wandr user".

New (architecture §6.15; M62–M64 are in `messages.js`):

| ID  | When | Text |
| --- | ---- | ---- |
| M62 | Burst limit (10 / 10 s) | You're sending messages too fast. Wait a moment and try again. |
| M63 | History can't load | Couldn't load messages. — **Try again** |
| M64 | Connection stopped by a newer one (G21) | This chat is open in too many places. Reload to use it here. — **Reload** |
| —   | Empty chat | No messages yet. Start the conversation. |
| —   | No collaborators, Plus owner | Share this trip to chat with the people you plan it with. — **Share** |
| —   | No collaborators, Free owner | M12 — **Upgrade to Wandr Plus** |
| —   | Input and button | Write a message… · **Send** |
| —   | Character counter | [n] / 1,000 |
| —   | Own message states | Sending… · Not sent · **Retry** |
| —   | Unread divider; jump button | New messages · [n] new messages |
| —   | Top of history | Start of the chat |
| —   | Day separators | Today · Yesterday · [Mon, Dec 14] |
| —   | No name | **Add your name to write** |
| —   | Tab label; card badge | Chat · [n] · [n] new · 99+ |

## 6. Out of scope (what we are NOT doing now)

- Editing or deleting messages (G15), reactions, replies, mentions, read receipts ("seen by"), typing indicators, online status.
- Images, files, voice messages, formatting, link previews.
- Email or push notifications for new messages; sounds (G10).
- Live My Trips counters (G17).
- Search in the chat; export of the history.
- Muting a chat; reporting or moderating messages (admins can't read chats, C3).
- Direct messages between two users.
- The AI assistant's conversation (its own spec; `ai:message` uses the same room).
- Several Render instances (one instance, no adapter, NFR-F5).

## 7. Technical plan

Delivered as one branch, two PRs: **server** first; **client** after the server is live on Render. The server PR is additive for the deployed client (new fields on `GET /trips` and `GET /trips/:id`, a new route, Socket.IO beside the REST API). Socket.IO is split the same way: the server PR adds `socket.io`, the Socket.IO server and every event the server sends (§7.2), so it is live and tested before any page connects; the client PR adds `socket.io-client` and the pages that connect (§7.3).

**Dependencies.** `socket.io` (server) and `socket.io-client` (client), both approved in architecture §23. One more: `socket.io-client` as a **server devDependency**, only for the tests: the server's integration specs must connect like a browser, and the server package can't import from `client/`. `clientId` uses the browser's `crypto.randomUUID()`, no package.

**Data.** New `Message` model and indexes (listed in the PR, added to the sync-indexes `MODELS` list). No data migration: there are no messages yet, so a member's missing `lastReadId` (null = count every message) is correct. The `lastReadAt: null` that the December backfill wrote stays in old documents; the schema ignores it and the contract step `$unset`s it.

### 7.1 What already exists

- `can()` has `readChat` (any member) and `sendChat` (member + owner on Plus, else 403 `CHAT_READ_ONLY`); the table test covers both. `loadTripAccess` is membership-scoped and loads the owner's plan.
- `LIMITS.chatMessageMaxChars` (sent in `/me` `plan.fixed`), `LIMITS.formerMembersPerTrip`, `BURST.socketConnect`, `BURST.chatSend`.
- `utils/authenticate.js` is already written for Socket.IO too (token → user, `deletingAt`, `tv`).
- `sharingService.dropMember` writes `formerMembers` with the name at that moment; invites `$pull` the entry back out (S4). Account deletion pulls the user from shared trips without an entry.
- `tripService.deleteOwned` is the one delete path for "Delete trip" and account deletion; its comment already reserves it for the chat cascade.
- `PATCH /account { displayName: null }` clears the name; `api/account.js#updateAccount` and `AuthContext.updateUser` exist.
- Client: `messages.js` has the §6.7 texts, `NAME_PROMPT*`, M25 for `CHAT_READ_ONLY`, `NAME_REQUIRED`, and now M62–M64 + `CHAT_RATE_LIMITED`. `UpgradeButton` returns to `pathname + search`, so `?tab=chat` survives Checkout. `axios` dispatches `plan:changed`, and `AuthContext` re-reads `/me` on it.
- M47 (trip-editing E2, the live "someone else saved" banner) is in architecture §6.12 and `messages.js`, waiting for this feature.

### 7.2 Server

**Model (`models/Message.js`).** `trip` (ObjectId, required), `sender` (ObjectId | null), `kind` (`'user'|'system'`), `text` (trimmed, 1–`LIMITS.chatMessageMaxChars`, Mongoose `maxlength` = UTF-16 length, the same count as the client), `clientId` (≤ 64, user messages only), `createdAt` (timestamps, no `updatedAt`). Indexes: `{ trip: 1, _id: 1 }` (history, unread counts); `{ trip: 1, sender: 1, clientId: 1 }` unique, partial on `sender: { $type: 'objectId' }` (Retry, G6); `{ sender: 1 }` partial on the same filter (account deletion's "Deleted user" step). Only `services/chatService.js` imports it (a guard test like `tripModelGuard`).

**Trip model.** `members.lastReadId: ObjectId | null` replaces `lastReadAt`. `sharingService.invite` sets it to `ObjectId.createFromTime(addedAt / 1000)` (G9, G14); `tripService.create` sets it for the owner the same way. `migrate-2026-12-model.js` writes `lastReadId: null` instead of `lastReadAt` for unmigrated trips.

**Limits (`config/plans.js`).** `LIMITS.chatCounterFromChars: 900` and `LIMITS.chatUnreadMax: 99`, sent in `/me` `plan.fixed` next to `chatMessageMaxChars` (`auth.controller.js#UI_LIMITS`). `LIMITS.chatPageSize: 50` and `LIMITS.chatCatchUpMax: 200` (history route), `LIMITS.socketsPerUser: 5`.

**`services/chatService.js`** (Message model only; never `Trip`):

- `send({ trip, user, text, clientId })` → `Message.create`; a duplicate-key error (Retry of a stored message) returns the stored one with `created: false`, so it isn't broadcast twice.
- `history({ trip, before, after })` → `before`: the 50 older, newest first then reversed; `after`: up to 200 newer in order; neither: the newest 50. Each answer has `hasMore`.
- `unreadCounts(trips, userId)` → for shared trips only (`members.length > 1`), in parallel: `countDocuments({ trip, _id: { $gt: lastReadId }, sender: { $ne: userId } }, { limit: chatUnreadMax + 1 })`. 100 means "99+". System messages and deleted users' messages (`sender: null`) count.
- `belongsTo(tripId, messageId)` for `chat:read`; `deleteForTrip(tripId)`; `anonymize(userId)` (`sender: null`).

**`services/chatView.js`.** Turns messages into `{ _id, kind, text, createdAt, clientId, sender: { id, name, status } | null }`. `status` is `member`, `removed`, `left`, `deleted` (`sender: null` on a user message) or `unknown` (in neither list). `name` is the member's current `displayName`, the `formerMembers` snapshot, or null. The client builds the label from `status` + `name` with `messages.js` (rule 8): "A Wandr user" for null or `unknown`, `CHAT_REMOVED` / `CHAT_LEFT`, `CHAT_DELETED_USER`. Names come from one `User.find` per page, as in `tripView`.

**`tripService` additions** (Trip model stays here):

- `markRead({ tripId, userId, messageId })` → one conditional update: `members: { $elemMatch: { user, $or: [{ lastReadId: null }, { lastReadId: { $lt: messageId } }] } }` → `$set members.$.lastReadId` (never moves back).
- `listForUser` adds `unread` to each summary (`chatService.unreadCounts`); `GET /trips/:id` adds `chat: { lastReadId, unread }` for the caller.
- `sharedOwnedIds(ownerId)` for `chat:state`.
- `deleteOwned` → checks the trip is the owner's, `chatService.deleteForTrip`, deletes the trip, then `realtime.tripDeleted(tripId)`; `update` → `realtime.tripUpdated(tripId, version)` after a save.

**History route.** `GET /trips/:id/messages?before=<id>|after=<id>` (not both; Mongo ids) in `trip.routes.js` behind `tripLimiter` → `verifyJWT` as today → `requireTripAccess('readChat')` → `{ messages, hasMore }`.

**Socket.IO (`src/socket/`).**

- `server.js`: `http.createServer(app)`, `attachSocket(server)`, then `listen`; shutdown calls `io.close()` before `disconnectDB`.
- `socket/index.js#attachSocket(httpServer)`: `new Server(httpServer, { path: '/socket.io', cors: { origin: env.CLIENT_ORIGINS }, maxHttpBufferSize: 16 * 1024 })`. Handshake (`io.use`): the `socketConnect` limit through a `MongoRateLimitStore('socketConnect')` called directly (`increment`, key = client IP: the last `X-Forwarded-For` entry, like `trust proxy` 1, else the socket address), then `authenticate(handshake.auth.token)`. `socket.data` = `{ userId, token }`. Errors: `next(new Error('UNAUTHORIZED'))`, `'RATE_LIMITED'` or `'INTERNAL'` (store or database down; never fail-open), never details.
- On connect: join `user:<id>`. More than 5 sockets in that room → the oldest (`handshake.issued`) gets `session:replaced` and `disconnect(true)` (G21).
- `socket/chatHandlers.js`, one function per event. Each one checks the payload shape (`tripId` a Mongo id, `text` a string, `clientId` a UUID, `messageId` a Mongo id), answers through the ack only if there is one, and turns errors into `{ error: { message, code } }` (`ApiError`), else `INTERNAL` with one `[socket] event=<name>` log line (never text, ids or tokens). Unknown events are ignored.
  - `chat:join { tripId }` → `loadTripAccess` + `can(readChat)` → join `trip:<id>` → ack `{ ok: true, readOnly }` (`readOnly` = `can(sendChat)` denied with `CHAT_READ_ONLY`).
  - `chat:leave { tripId }` → leave the room.
  - `chat:send { tripId, text, clientId }` → `authenticate(socket.data.token)` again (expiry, `tv`, `deletingAt`, fresh user) → name (400 `NAME_REQUIRED`) → trimmed length (400 `VALIDATION_ERROR`) → `chatSend` bucket (429 `CHAT_RATE_LIMITED`) → `loadTripAccess` + `can(sendChat)` → `chatService.send` → `chat:message` to `trip:<id>` (only when created) → ack `{ message }`. The bucket is an in-memory sliding window per user (`socket/burst.js`), as architecture §18 says.
  - `chat:read { tripId, messageId }` → `can(readChat)` → `chatService.belongsTo` → `tripService.markRead`.
- `socket/realtime.js`, the one way services reach sockets; every function is a no-op until `attachSocket` ran (scripts, REST-only tests):
  - `tripUpdated(tripId, version)` → `trip:updated`.
  - `tripDeleted(tripId)` → `trip:deleted`, then `socketsLeave('trip:<id>')`.
  - `memberRemoved(tripId, userId)` → `io.in('user:<id>').socketsLeave('trip:<id>')` and `chat:removed { tripId }` to `user:<id>`.
  - `chatState(tripId, readOnly)` → `chat:state` to `trip:<id>`.
  - `disconnectUser(userId)` → `io.in('user:<id>').disconnectSockets(true)`.

**Callers.**

- `sharingService.dropMember` (remove, leave) → `realtime.memberRemoved` after the update.
- `accountService` STEPS: after `lock`, `sockets` (`realtime.disconnectUser`); `sharedTrips` reads the trip ids first and calls `realtime.memberRemoved` for each; a new `messages` step (`chatService.anonymize`) after it. Owned trips already go through `deleteOwned` (messages deleted, `trip:deleted`). Every step stays repeatable for `finish-deletions.js`.
- `billingService.syncCustomer` reads the user's plan key before and after its update; when `plus` is gained or lost it calls `tripService.sharedOwnedIds` and `realtime.chatState` for each (G22).
- Password change or reset bumps `tokenVersion`: open sockets keep reading until they reconnect, and the next `chat:send` fails `INVALID_TOKEN` (the client then checks `/auth/me` and logs out).

**Errors.** `CHAT_RATE_LIMITED` (429) and the existing `NAME_REQUIRED`, `CHAT_READ_ONLY`. No new HTTP method or header, so CORS in `app.js` doesn't change.

### 7.3 Client

- **`vite.config.js`:** proxy `'/socket.io': { target: 'http://localhost:5000', ws: true }`.
- **`lib/socket.js`:** one `io()` instance, `autoConnect: false`, URL = `VITE_API_BASE_URL` without `/api` (same origin when unset), `path: '/socket.io'`, `auth: (cb) => cb({ token: localStorage.getItem(TOKEN_KEY) })`. Ref-counted `acquire()` / `release()`, so the socket is open only while a trip page is; `logout` disconnects it. `connect_error` `UNAUTHORIZED` → `refreshUser()` (a real 401 logs out through axios); anything else retries on its own. `session:replaced` → state `replaced`, no reconnect (M64).
- **`hooks/useTripSocket(tripId, handlers)`:** acquires the socket, emits `chat:join` on every `connect` (also after a restart), exposes `{ connected, readOnly, replaced }`, and passes on `chat:message`, `chat:state`, `trip:updated`, `trip:deleted`, `chat:removed` for this trip.
- **`lib/chatState.js`** (pure reducer, tested): `loaded` / `older` / `newer` pages, `incoming` (merge by `_id`, and an own pending message by `clientId`), `pending`, `acked`, `failed`, `retry`; kept in `_id` order. **`lib/chat.js`** (pure): `countChars` (trimmed `.length`), `groupMessages` (same sender within 5 minutes), `daySeparator(date, now)` ("Today", "Yesterday", en-US "Mon, Dec 14", the year if not this year), `senderLabel(sender)`, `unreadLabel(n)` ("99+" from 100). **`lib/linkify.js`** (pure): splits text into text and `http(s)://` link parts; the component renders links as `<a target="_blank" rel="noopener noreferrer nofollow">`.
- **`api/chat.js`:** `getMessages(tripId, { before, after })`.
- **`hooks/useChat(tripId, { active })`:** the first load (`after=lastReadId` when `chat.unread > 0`, else the newest page; M63 + Try again on failure), older/newer pages on scroll, catch-up after every reconnect (`after=<lastId>` while `hasMore`), sending with `socket.timeout(10_000).emitWithAck` (timeout or error → "Not sent"; `NAME_REQUIRED` → name prompt, text kept; `CHAT_RATE_LIMITED` → M62, text kept; `CHAT_READ_ONLY` → read-only and `plan:changed`; 401 codes → `refreshUser()`), and `chat:read` (only while `active`, the page is visible and the newest message is in view through an IntersectionObserver; only forward). Only the latest run sets state (a per-run flag, as in `useFetch`).
- **`components/chat/`:** `ChatPanel` (list + input; states from §5.2: read-only M25 + `UpgradeButton` for the owner, no collaborators G13 with Share / M12 + `UpgradeButton`, no name, M64 + Reload, "Reconnecting…" bar), `MessageList` (day separators, divider, groups, "Start of the chat", "[n] new messages" jump, a polite `aria-live` region for others' messages), `MessageBubble` (own right-aligned, "Sending…" / "Not sent · Retry", `break-words`), `ChatInput` (`textarea`, counter from `plan.fixed.chatCounterFromChars`, Enter by `matchMedia('(pointer: coarse)')`, sticky above the keyboard, Send ≥ 44 px), `NamePrompt` (`ui/Dialog`, `updateAccount({ displayName })` → `updateUser`).
- **`pages/TripPage.jsx`:** `components/trips/TripTabs` (**Plan** · **Chat** with "Chat · [n]"; `?tab=chat`). The URL helpers keep both `tab` and `share` (today's `setSharing` replaces the whole query). Once opened, Chat stays mounted and hidden on the Plan tab (draft and scroll kept, G11); `TripEditor` stays mounted and hidden on the Chat tab (G19). The page owns `useTripSocket`:
  - `trip:updated` with a newer `version` → `refetch()` when not editing; while editing, `TripEditor` gets `remoteVersion` and shows M47 with **Reload** (`onReload`).
  - `trip:deleted` → M21; `chat:removed` → M22 (G20). Both leave through the same path as `onGone`, which lets the editor's `useBlocker` through.
  - `chat:state` → chat read-only or writable, and `refetch()`, so an editor's **Edit** and M26 follow at once.
  - Chat label count: `chat.unread` from `GET /trips/:id`, plus others' messages that arrive while Chat isn't active or the page is hidden; reset by `chat:read`.
- **`pages/DashboardPage.jsx`:** `refetch()` on `visibilitychange` to visible (G17). **`components/trips/TripCard.jsx`:** "[n] new" from `unread` (shared trips only).
- **`lib/billing.js`:** `CHAT_READ_ONLY` into `PLAN_CHANGE_CODES`.
- **`lib/messages.js`:** the §6.15 texts as named keys (e.g. `CHAT_EMPTY`, `CHAT_SHARE_HINT`, `CHAT_PLACEHOLDER`, `CHAT_SEND`, `CHAT_COUNTER`, `CHAT_SENDING`, `CHAT_NEW_DIVIDER`, `CHAT_NEW_JUMP`, `CHAT_START`, `CHAT_TODAY`, `CHAT_YESTERDAY`, `CHAT_ADD_NAME`, `TAB_PLAN`, `TAB_CHAT`, `CHAT_NEW_BADGE`). `CHAT_FORECAST_UPDATE` keeps its two parameters.

### 7.4 Tests

- **Server:** `startTestApp({ sockets: true })` also listens on a free port, attaches Socket.IO and returns `connect(token, ip)` (`socket.io-client`, `X-Forwarded-For` from `ipFactory` in `extraHeaders`); stopping closes both.
  - `test/api.chat.test.js`: every row of §8 "Automated" for join, send, read and the history route.
  - `test/chatRealtime.test.js`: remove, leave, trip deletion, account deletion, `syncCustomer` with `stripeStub` → the right events, and the next send refused.
  - `test/chatService.test.js`: catch-up beyond 200, unread with system messages and `sender: null`, the 100 cap.
  - Updated: `api.trips` (`unread`, `chat`), `api.sharing` (`lastReadId` on add), `api.deleteAccount` + `finishDeletions` (new steps), `api.me` (`chatCounterFromChars`), `tripModelGuard` + a Message guard.
- **Client:** `test/chatState.test.js`, `test/chat.test.js` (day separators under several `TZ` values, grouping, labels, counter), `test/linkify.test.js` (`javascript:`, `data:`, trailing punctuation, long URLs); `test/messages.test.js` gets samples for the new templates.

## 8. How to test

**Automated (server, Socket.IO test client):**

- `chat:join`, `chat:send`, `chat:read` and the history route call the right `can()` action.
- Member of a Plus owner's trip (owner, editor, viewer, Free viewer) → can send; non-member → refused, no messages; Partner/link visitor → never joins.
- Owner on Free → `CHAT_READ_ONLY` for every member; owner upgraded → `chat:state` writable, send works; downgrade → `chat:state` read-only to open sockets.
- Text: empty / spaces → refused; 1,000 → ok; 1,001 → refused; an emoji at the limit counted the same as the client; HTML stored and returned as plain text.
- No display name → `NAME_REQUIRED`; name cleared later → `NAME_REQUIRED` again.
- Retry with the same `clientId` → one stored message.
- 11 messages in 10 s → the 11th refused with `CHAT_RATE_LIMITED`.
- Remove / leave / delete trip / delete account → socket leaves the room, `chat:removed` or `trip:deleted`; next send refused.
- `after=<id>` returns only newer messages in order, ≤ 200 with `hasMore`; `before=` pages of 50.
- Unread: messages from others and system messages count; own don't; reset by `chat:read`; never moves back; capped at 99; unshared trips 0; a new or re-added member starts at 0.
- Labels: removed → "(removed from the trip)", left → "(left the trip)", deleted → "Deleted user", re-added → plain name, no name → "A Wandr user".
- Sixth socket → the oldest gets `session:replaced` and is disconnected.

**Client:** link building (http/https only, never `javascript:`), message merge by `clientId`/`_id`, the date separators under several `TZ` values, the counter threshold from `plan.fixed`.

**Manual (live site, Plus owner + Free editor + Free viewer, two browsers and a phone):**

1. Owner shares the trip; all three open Chat; names asked once; messages arrive instantly everywhere.
2. Viewer on the Plan tab: Chat label counts up; My Trips card shows "[n] new"; opening Chat clears it, with the divider at the first unread.
3. Turn the network off on the phone: "Reconnecting…", draft kept; others send 3 messages; network on: the 3 appear in order.
4. Redeploy on Render while chatting: everyone reconnects; nothing lost or doubled.
5. Send 11 messages quickly → M62.
6. Paste 1,200 characters → counter red, Send disabled.
7. Owner removes the viewer while their trip page is open on Plan → M22; their messages marked; re-add → plain name, whole history, 0 unread.
8. Downgrade the owner (Stripe test clock) → every open chat shows M25 at once; owner sees Upgrade; re-upgrade → writable.
9. Editor starts editing, switches to Chat and back → the edit is still there.
10. Open the chat in 6 tabs → the first shows M64.
11. Trip with no collaborators: Plus owner sees Share, Free owner sees M12 + Upgrade.
12. **[once Alerts]** Forecast alert (run the job by hand) → system message in the chat, counted as unread for others.
13. Mobile 375 px and 320 px: keyboard doesn't hide the input; long URL wraps; "[n] new messages" button.

## 9. Progress log ← what's done, what's left

- 2026-12-15: spec drafted from UC-3, brief 3.14 and architecture §1–§2, §6.7, §9.2, §12, §13, §18, §20.2.
- 2026-12-16 server: §7.2 built. `socket.io` 4.8 (+ `socket.io-client` as a devDependency for tests); `models/Message.js` (3 indexes, in `sync-indexes`); `members.lastReadId` (set on create and invite); `LIMITS` `chatCounterFromChars`, `chatPageSize`, `chatCatchUpMax`, `chatUnreadMax`, `socketsPerUser`; `services/chatService.js`, `chatView.js`; `GET /trips/:id/messages`; `unread` on `GET /trips`, `chat` on `GET /trips/:id`; `src/socket/` (handshake with the `socketConnect` store, the 5-connection cap, `chat:join|leave|send|read`, in-memory `chatSend` burst, `realtime.js`); hooks in `tripService` (update, delete), `sharingService` (remove, leave), `accountService` (new `sockets` and `messages` steps, `chat:removed` for shared trips) and `billingService.syncCustomer` (`chat:state`). Tests: `api.chat.test.js` (31), `chatRealtime.test.js` (12), `socketBurst.test.js`, Message model guard; `startTestApp({ sockets: true })` and `test/helpers/chat.js`. 595 server tests pass.
- 2026-12-16: server PR merged (#35), indexes built on production, Socket.IO answering on Render.
- 2026-12-16 client: §7.3 built. `socket.io-client` 4.8; `lib/socket.js` (one shared connection while a trip page is open, closed on logout and on an expired session), `hooks/useTripSocket` (joins on every connect, retries a refused handshake after 5 s), `hooks/useChat` (first load at the first unread, pages, catch-up after reconnect, sending with Retry, read marks); pure `lib/chat.js`, `lib/chatState.js`, `lib/linkify.js`; `components/chat/` (`ChatPanel`, `MessageList`, `MessageBubble`, `ChatInput`, `NamePrompt`); `TripTabs` and the trip page (`?tab=chat`, query params kept together, Plan and Chat kept mounted, `trip:updated` / M47, `trip:deleted` M21, `chat:removed` M22, `chat:state` re-reads the trip); My Trips refreshes on focus and shows "[n] new"; `CHAT_READ_ONLY` in `PLAN_CHANGE_CODES`; §6.15 texts in `messages.js`. Tests: `chat.test.js` (3 time zones), `chatState.test.js`, `linkify.test.js`, messages; 239 client tests pass.
- 2026-12-16: still waiting: **[once AI]** (the Assistant tab), **[once Alerts]** (forecast system messages), **[once PWA]** (coming back to the installed app counts as a reconnect).
- 2026-12-16: the **[once AI]** Assistant tab is built by `feature/ai-assistant` (Plan · Chat · Assistant, `?tab=assistant`). Still waiting: **[once Alerts]**, **[once PWA]**.
- 2026-12-17: the **[once PWA]** criterion is built by `feature/pwa`: coming back to the page or the installed app reconnects at once (`useTripSocket` on `visibilitychange`), and the catch-up loads missed messages. A trip opened offline from a device copy shows "You're offline." in the Chat tab (history is never stored). Still waiting: **[once Alerts]**.
- 2026-12-17: the **[once Alerts]** criteria are built by `feature/forecast-alerts`: the alert job posts the forecast text as a system message (`chatService.postSystem`), emitted live and unread for every member; `SystemMessage` already shows it centred with the weather icon and the time. Checked in a browser with the job run by hand. Nothing is waiting any more.
