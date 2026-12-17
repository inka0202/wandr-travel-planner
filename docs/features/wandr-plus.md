# Wandr Plus (Stripe billing)

**Status:** done.
**Priority:** Protect (Stripe and Wandr Plus, Plan Stage 2 cut list)
**Risk level:** full
**Uses shared modules:** PLANS / can() / Stripe webhook

## 1. Goal

**For the user:** upgrading should take under a minute, from whatever limit they just hit, and bring them straight back to what they were doing with the new limits already working. After that, they should always know where they stand: which plan, when it renews or ends, and what to do when a payment fails. Ending Plus must never cost them data.

**For the business:** Plus is Wandr's main income (€2.99/month, €24.99/year) and the thesis's proof that the plan system works end to end: Checkout → webhook → PLANS → `can()` → downgrade freeze → re-upgrade. Every limit message elsewhere in the app ends in "Upgrade to Wandr Plus", so this flow is what all those buttons lead to.

## 2. Use cases

- **Brief 3.9** Payments and Wandr Plus subscription; **3.3**, **3.4**, **3.10** (what freezes when Plus ends).
- **UC-1 E2** ("Finishing your upgrade…" after Checkout), **UC-2 E1 3a** (upgrade from Share, then the Normal Course starts again), **UC-2 E8**, **UC-3 E4**, **UC-4 E4** (frozen states).
- **Decisions** A6, B1–B4 (stage 1 decisions).
- **architecture.md** §1.1 (Free / Plus / Partner), §2 (when Plus ends), §3 (limits), §6 (upgrade button rule), §6.4 (M24–M31b, M51–M55), §9.5 (account deletion), §10.2–§10.3 (`planKeyOf`, `/me`), §12 (`billing` limiter), §17.1–§17.2 (Checkout, sync, portal, webhook), §21 (`ALREADY_PLUS`, `PAYMENTS_UNAVAILABLE`).

Already settled and **not** reopened here: Stripe test mode only; the webhook (and `syncCustomer`) is the only thing that changes a plan; Plus stays while cancelled-until-period-end and while Stripe retries (`past_due`); downgrade only when Stripe ends the subscription; monthly ↔ yearly switching is out of scope (B4); account deletion cancels at once with no refund (B1).

**Not built yet, not built here:** sharing, chat and Socket.IO, folders, the AI assistant, destination comparison, forecast alerts, offline support (PWA) and Partner accounts. Criteria marked **[once Sharing]**, **[once Socket.IO]**, **[once Folders]**, **[once AI]**, **[once Compare]**, **[once Alerts]**, **[once PWA]** or **[once Partner]** apply when that module exists; until then nothing in this feature may bypass it. Plan state for those features already lives in PLANS, so they unfreeze by themselves once built.

**Picked up from other specs** (`[once Stripe]` in `trip-editing.md`): "Upgrade to Wandr Plus" on M27, and a trip editable again after upgrading while M27 shows.

**Decisions for this spec (2026-12-15).** All agreed (P1–P11 in v2–v3, P12–P19 in v5).

| #   | Decision |
| --- | -------- |
| P1  | **Plan picker before Checkout.** Every "Upgrade to Wandr Plus" button opens a small Wandr dialog to choose Monthly or Yearly, then **"Continue to payment"** opens Stripe Checkout. Needed because `POST /billing/checkout` takes one `interval`. The architecture §6 rule now reads "…opens the plan picker, then Stripe Checkout". |
| P2  | **Return to where the user started.** After Checkout (paid or cancelled), the user lands back on the page where they pressed the button, through the success page when paid. From Share (UC-2 E1 3a) that means the sharing panel opens again. |
| P3  | **Test-mode notice** in the plan picker with the test card number. In test mode Stripe declines every real card, so a tester who types their own card just gets an error. The notice is shown only while Wandr uses a test key, so it disappears by itself if payments ever go live. |
| P4  | **Failed-payment banner (M29) on every page** for the paying user, with **"Update card"**; dismissible for the browser session, back on the next visit while the payment is still failing. Collaborators never see it. |
| P5  | **Resume before the period ends** happens in the Stripe Customer Portal ("Manage billing"); Wandr doesn't build its own resume button. A cancelled-but-still-Plus user can't start a new Checkout (`ALREADY_PLUS`). |
| P6  | **Customer Portal is limited** (Dashboard setting, like the failed-payments setting in §17.2): card update, invoice history, cancel **at period end only**, resume. No plan switching (B4), no immediate cancellation. |
| P7  | **Today's usage carries over** on upgrade and downgrade: the daily counters don't reset. Upgrading after 5 AI messages leaves 20; downgrading after 100 searches blocks search until midnight (Warsaw time). |
| P8  | **One subscription per account, by prevention only.** While a user's Checkout is still open, pressing "Continue to payment" again (another tab, another device) opens **the same** Checkout, not a new one, so it can be paid only once. No automatic refund: if a second subscription still appears (rare, §4), it's an accepted risk fixed by hand in the Stripe Dashboard. |
| P9  | **Prices shown in Wandr always match Checkout**: they're read from the Stripe prices, not typed into the copy, and shown with "incl. VAT". |
| P10 | **The M27a downgrade banner** shows on My Trips until the user dismisses it, once per downgrade. |
| P11 | **Public plans page `/plus`.** Anyone can open it, guests included: Free vs Plus comparison, prices, and **"Upgrade to Wandr Plus"**, which leads each account type to its next step (§5.7). The billing page's Free state uses the same comparison. |
| P12 | **Success-page polling fits the `billing` limiter.** The page syncs every **5 s** for up to 30 s (7 calls); with the checkout call that stays within the shared 10 / 15 min. "Check again" is one more call. No separate limiter. |
| P13 | **Dates** on the billing page and in M28 / M54 use the app's format, "Jan 15, 2027" (`lib/dates.js`), for the day in Warsaw time. |
| P14 | **The picker and `/plus` list every Plus benefit**, including sharing, chat, AI, folders, comparison and alerts before they are built. Accepted for test mode; nobody really pays. |
| P15 | **Partner Checkout** → 403 `PARTNER_CANNOT_BUY_PLUS` (added to architecture §21; shown as M43, the UI never offers it). |
| P16 | **Unverified users** have no "Billing" item in the account menu. Opening `/billing` directly shows M11 with **"Resend verification email"**. |
| P17 | **"Save [n]%"** is worked out from the two Stripe prices, rounded down (€24.99 against 12 × €2.99 → 30%), so it stays right if prices change. |
| P18 | **A reused Checkout (P8) returns to the page the first tab started from.** Accepted: rare, and nothing breaks. |
| P19 | **Stripe's "limit customers to one subscription"** Checkout setting is on: a customer who already has a subscription is sent to the portal instead of paying again. It needs the portal's login link enabled. It doesn't cover two open Checkouts (P8 does). On the deployment checklist with the other Dashboard settings. |

## 3. Acceptance criteria

**Who can start an upgrade**

- [ ] A Free (verified, `accountType: 'user'`) user who selects **"Upgrade to Wandr Plus"** sees the plan picker (P1).
- [ ] An unverified user who selects it sees M11 ("Confirm your email to upgrade to Wandr Plus") with **"Resend verification email"**; no picker, no Checkout (B3).
- [ ] A guest who selects it (e.g. on `/plus`) goes to **Log in** / **Register**, keeping the return address (`next`, through `safeNext`), and lands back where they were.
- [ ] The server refuses Checkout for Partners (C2). **[once Partner]** A Partner never sees an upgrade button.
- [ ] A Plus user (including cancelled-until-period-end and `past_due`) never sees an upgrade button; the server answers 409 `ALREADY_PLUS` if asked anyway (P5).
- [ ] An admin follows their own plan (C3).
- [ ] The server decides all of this (`planKeyOf`, PLANS `canBuyPlus`); the client only hides buttons.

**Plan picker and Checkout**

- [ ] The picker shows Monthly and Yearly with prices from Stripe (P9), Yearly pre-selected and marked "Save [n]%", a short benefit list with numbers from PLANS, and the test-mode notice (P3).
- [ ] **"Continue to payment"** calls `POST /billing/checkout { interval }`, shows "Opening checkout…" and is disabled until it answers, so a double tap opens one Checkout.
- [ ] On success the browser goes to the Stripe Checkout URL in the same tab.
- [ ] While the user already has an open, unpaid Checkout, "Continue to payment" opens that same Checkout, even with the other interval chosen; the picker then says M55 (P8).
- [ ] The test-mode notice shows only while Wandr runs on a Stripe test key (P3).
- [ ] Stripe unavailable → M42 in the picker; the picker stays open.
- [ ] Offline → the button is disabled with "You're offline." (no request).
- [ ] Card details never reach Wandr (Stripe-hosted Checkout).

**Public plans page (`/plus`, P11)**

- [ ] Anyone can open `/plus`, logged in or not; it's linked from the navbar for guests and Free users, and from the account menu.
- [ ] The comparison shows the Free and Plus numbers from PLANS (via the server), never typed into the page, and prices from Stripe (P9).
- [ ] The button leads each account type to its next step: guest → Log in / Register and back to `/plus`; unverified → M11; Free → the picker; Plus → "You're on Wandr Plus." with **"Manage billing"** (to `/billing`). **[once Partner]** Partner → the Partner note, no button (C2).

**Back from Checkout: paid**

- [ ] The success page shows M31 ("Finishing your upgrade…") and calls `POST /billing/sync { sessionId }`, retrying every 5 s for up to 30 s (§17.1, P12).
- [ ] When the plan is Plus, it shows M51 with **"Continue"**, which goes back to the starting page (P2); with no starting page, My Trips.
- [ ] From then on, without logging out, the new limits work: trips over the Free limit (M27) are editable again, saving new trips works again (M8), search allowance 150 (P7). **[once Sharing]** sharing unfreezes; **[once Folders]** folders come back (trips outside folders in "Unsorted"); **[once AI]** AI allowance becomes 25.
- [ ] **[once Socket.IO]** Collaborators' open chats of the user's trips unfreeze at once (`chat:state`, §18).
- [ ] After 30 s without Plus, the page shows M52 with **"Check again"** and **"Go to my trips"**. The webhook still upgrades the account when it arrives; the next `/me` shows Plus.
- [ ] A success page opened without a `session_id`, or with a session that isn't the user's own, goes to `/billing` and changes nothing.

**Back from Checkout: cancelled**

- [ ] The user lands back on the starting page with the toast M53. Nothing changed.

**Billing page (`/billing`, from the account menu "Billing")**

- [ ] **Free:** "You're on the Free plan.", the Free vs Plus comparison and **"Upgrade to Wandr Plus"**.
- [ ] **Unverified:** no "Billing" menu item; `/billing` shows M11 with **"Resend verification email"** (P16).
- [ ] **Plus, renewing:** plan and interval ("Wandr Plus · Monthly" / "· Yearly"), price, "Renews on [date]", **"Manage billing"**.
- [ ] **Plus, cancelled at period end:** M28 ("Plus until [date]") with M54 and **"Manage billing"** (resume there, P5).
- [ ] **Plus, payment failing (`past_due`):** M29 with **"Update card"** (opens the portal).
- [ ] **"Manage billing"** / **"Update card"** call `POST /billing/portal` and open the Stripe Customer Portal; Stripe down → M42.
- [ ] Back from the portal, the page shows the new state within a few seconds without a manual reload (changes arrive by webhook).
- [ ] Dates are shown for the day in Warsaw time, as "Jan 15, 2027" (P13).
- [ ] Guests are sent to Log in. **[once Partner]** Partners don't have this page (redirected to `/reports`).

**Failed payment and the end of Plus**

- [ ] While `past_due`, the user keeps every Plus feature and sees the M29 banner on every page (P4).
- [ ] When Stripe ends the subscription (after the last retry or at the end of a cancelled period), the webhook moves the user to Free and architecture §2.2–§2.3 applies at once: nothing is deleted.
- [ ] On their next page load, a downgraded user sees M27a on My Trips until dismissed (P10). **[once Folders]** M30 when they had folders.
- [ ] Open pages pick up a plan change without a reload: the client re-reads `/me` when the window regains focus and after any plan-related 403 (`PLUS_REQUIRED`, `TRIP_FROZEN`, `TRIP_OVER_FREE_LIMIT`, `TRIP_LIMIT_OVER_FREE`; **[once Sharing / Socket.IO / AI]** `SHARING_FROZEN`, `CHAT_READ_ONLY`, `AI_FREE_SCOPE`).
- [ ] Re-subscribing brings everything back as it was (architecture §2.1).

**Account deletion**

- [ ] Deleting an account with Plus or `past_due` shows M31a, then cancels the subscription in Stripe at once, with no refund (§9.5 step 2, B1). Stripe down → 503 `PAYMENTS_UNAVAILABLE` (M42), `deletingAt` cleared, nothing deleted.

**Integrity**

- [ ] Only the webhook and the success-page sync (both through `syncCustomer`) change the plan fields of `user.stripe`. Nothing the browser sends can grant Plus.
- [ ] A user can't open a second Checkout while one is open (P8).
- [ ] Every upgrade entry point built so far (§5.6) shows the same button text, **"Upgrade to Wandr Plus"**.

## 4. Edge cases and errors

| Case | What happens |
| ---- | ------------ |
| **Network error** pressing "Continue to payment" | Existing "Connection failed. Check your internet and try again."; picker stays open. |
| **Billing burst limit** (10 / 15 min) | Existing "Too many requests. Try again in 15 minutes." The success page's polling stays within it (P12). |
| **Stripe down** at Checkout, portal or sync | M42. On the success page, retrying continues; after 30 s, M52. |
| **User closes the tab during Checkout** | Nothing changes. An unpaid Checkout expires on its own. |
| **Paid, then closes the tab before the success page** | The webhook upgrades the account; next visit shows Plus. |
| **Webhook late or down** | The success-page sync grants Plus anyway (re-fetched from Stripe). A missed cancellation or ending is applied when Stripe's retries get through (up to 3 days): the user may keep Plus a little longer. Accepted. |
| **Two tabs, two Checkouts** | The second tab gets the same open Checkout (P8, M55). It returns to the page the **first** tab started from (P18). |
| **Two subscriptions anyway** (rare: e.g. the first Checkout expired while its payment was still being processed, and a second one was paid) | Accepted risk (P8). The user stays Plus; they can cancel one in the portal, or it's cancelled and refunded by hand in the Stripe Dashboard. `syncCustomer` must still pick one subscription consistently (§7). |
| **Open Checkout expired** | The next "Continue to payment" starts a new one. |
| **Customer already has a subscription** (local plan stale, e.g. webhook late) | Stripe sends them to the portal instead of a second payment (P19). |
| **Back button from Checkout** | Same as cancelled: starting page, M53. |
| **Success page reloaded later** | Syncs again (idempotent); shows M51 if Plus. |
| **Return address outside the site** | Ignored: the user goes to My Trips (validated on the server and with `safeNext`). |
| **Unverified user** | M11 + "Resend verification email"; server 403 `EMAIL_NOT_VERIFIED`. |
| **Partner** (via API) | 403 `PARTNER_CANNOT_BUY_PLUS` (P15) → M43; the UI never offers it. |
| **Already Plus** (two tabs, or cancelled-until-period-end) | 409 `ALREADY_PLUS` → refresh `/me`, show the billing page state. |
| **Card needs 3-D Secure** at Checkout | Handled inside Checkout. |
| **Renewal needs 3-D Secure or the card is declined** | Stripe marks the subscription `past_due`: user keeps Plus, M29 banner; they pay or change the card in the portal. |
| **All retries fail** | Stripe cancels the subscription (Dashboard setting, §17.2) → Free → §2.2. |
| **Cancelled, then resumed in the portal** | Stays Plus; M28 disappears; renews as normal. |
| **Upgrade mid-day after using the Free allowance** | Counters carry over (P7): 60 searches used → 90 left. **[once AI]** 5 AI messages used → 20 left. |
| **Downgrade mid-day after heavy use** | Counters carry over (P7): over 60 searches → M1 until midnight. **[once AI]** over 5 AI messages → M32a. |
| **Downgrade while editing** | The next save is refused by `can()`: M27 (as in the trip editing spec). **[once Socket.IO / AI]** M26 / M25 / M32 while chatting or messaging the AI. |
| **Downgrade with more than 3 owned trips** | C4 editable set; M8 on saving new; M27 on the rest. |
| **Upgrade while M27 or M8 shows** (**[once Sharing]** M12, M24) | After M51 and "Continue", the action works without logging out. |
| **[once Socket.IO]** Owner's Plus ends while collaborators chat | Their chat turns read-only at once (M25, `chat:state`). |
| **Account deletion with Plus or `past_due`** | M31a; cancelled at once, no refund (§9.5). Stripe down → M42, nothing deleted. |
| **Global daily budgets** (Gemini, OpenTripMap, geocoding, email) | Not affected by billing. Upgrading doesn't bypass a used-up global budget: a Plus user still sees M34 / M35a / M37a. The picker's benefit list doesn't promise otherwise. |
| **Mobile screen** (320–375 px) | Picker as a bottom sheet; both options and the button visible without scrolling at 375 px; touch targets ≥ 44 px. Checkout and the portal are Stripe's mobile pages. |
| **[once PWA]** Installed app | Checkout and the portal open from the app and must return into it; checked by hand on Android and iOS (§8). |
| **Offline** | Upgrade, "Manage billing" and "Update card" disabled with "You're offline." |
| **Email** | Wandr sends no billing emails (architecture §5). Stripe's own receipts are Stripe's. |

## 5. Interface and copy

`[n]` and prices are filled at run time: numbers from PLANS (via the server), prices from Stripe. None is typed into the client.

### 5.1 Plan picker (dialog; bottom sheet on mobile)

- Title: **Upgrade to Wandr Plus**
- Options (radio cards): **Monthly**, [price] / month · **Yearly**, [price] / year, badge "Save [n]%" (pre-selected). "incl. VAT" under the prices (P9).
- Benefits (all of them, P14): "[n] searches a day" · "Up to [n] saved trips" · "Share trips with up to [n] people and chat together" (`maxMembers` − 1) · "[n] AI messages a day, in all your AI trips" · "Folders, destination comparison and forecast alerts"
- Small print: "Cancel anytime. You keep Plus until the end of the period you've paid for."
- Test notice (P3): "Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any CVC."
- Buttons: **Continue to payment** ("Opening checkout…" while waiting) · **Cancel**

### 5.2 Success page (`/billing/success`)

- While syncing: M31 "Finishing your upgrade…" with a spinner.
- Done: M51, **Continue**
- Timeout: M52, **Check again** · **Go to my trips**

### 5.3 Billing page (`/billing`, title "Billing")

| State | Content |
| ----- | ------- |
| Free | "You're on the Free plan." · Free vs Plus comparison (Free and Plus columns, numbers from PLANS) · **Upgrade to Wandr Plus** |
| Unverified | M11 · **Resend verification email** (P16) |
| Plus, renewing | "Wandr Plus · Monthly" (or Yearly) · "[price] / month" (or year) · "Renews on [date]" · **Manage billing**, hint "Change your card, see invoices or cancel." |
| Plus, cancelled | M28 "Plus until [date]" · M54 · **Manage billing** |
| Plus, payment failing | M29 · **Update card** |
| Loading the new state after the portal | "Updating…" |

### 5.4 Banners

- M29 on every page while `past_due` (P4): text + **Update card** + close (×).
- M27a on My Trips after a downgrade (P10), with close (×). **[once Folders]** M30 under M27a in the same banner, closed with its × (folders spec F9).

### 5.5 Messages

Reused word for word: M11, M24, M25, M26, M27, M27a, M28, M29, M30, M31, M31a, M42, M43, "Resend verification email", "Upgrade to Wandr Plus", and from §6.10 "Connection failed. Check your internet and try again." and "Too many requests. Try again in 15 minutes."

New, in architecture §6.4 and `messages.js` (v4):

| ID  | When | Text |
| --- | ---- | ---- |
| M51 | Success page, Plus confirmed (first upgrade or returning) — **Continue** | You're on Wandr Plus. Your new limits work right away. |
| M52 | Success page, no confirmation after 30 s — **Check again** · **Go to my trips** | We haven't received confirmation of your payment yet. This usually takes a few minutes. |
| M53 | Back from a cancelled Checkout (toast) | Checkout cancelled. You haven't been charged. |
| M54 | Billing page, cancelled (under M28) | Your plan won't renew. You can resume it before [date] in Manage billing. |
| M55 | Picker, a Checkout is already open (P8) | You already started a payment. We'll take you back to it. |

New, unnumbered (to architecture §6 with the implementation, like §6.12 for trip editing):

| When | Text |
| ---- | ---- |
| `/plus`, Partner | Partner accounts can't buy Wandr Plus. To plan trips, register a separate user account. |
| `/plus`, Plus | You're on Wandr Plus. — **Manage billing** |
| Picker and billing buttons while offline | You're offline. |
| Billing page, Free | You're on the Free plan. |
| Billing page, renewing | Renews on [date] |
| Picker, `/plus` | §5.1 and §5.7 texts |

### 5.6 Where "Upgrade to Wandr Plus" appears (Free users only)

- **Limits:** M4, M5, M8 (save limits); M1 for a Free user (search limit; not for guests or unverified users, who get M1 / M2 as today). **[once AI]** M32a (AI messages used up).
- **Locked features:** M27 (read-only trip, owner). **[once Sharing]** M12 (Share), M24 (sharing panel, owner). **[once AI]** M32 (AI outside the AI trip), M33 for a **Free editor** (not for viewers: upgrading wouldn't let them message). **[once Folders / Compare / Alerts]** the locked folder, comparison and forecast alert controls.
- **After a downgrade:** M27a. **[once Folders]** M30.
- **Always there:** `/plus`, the billing page, the account menu ("Upgrade to Wandr Plus" for Free users; "Billing" for verified user accounts, P16).
- **Never for:** Partners and Plus users. Guests see the button only on `/plus` (it leads to Log in / Register); unverified users who press it get M11.

### 5.7 Plans page (`/plus`, P11)

- Title: **Wandr Plus**; subtitle "Plan more trips, share them with friends and let AI help."
- Comparison table, Free vs Plus, rows: searches a day · saved trips · sharing and group chat · AI assistant · folders · destination comparison · forecast alerts (all rows, P14). Numbers from PLANS.
- Prices: "[price] / month or [price] / year (save [n]%)", "incl. VAT" (from Stripe).
- Button and notes by account type: §3 "Public plans page".
- Small print as in the picker: "Cancel anytime. You keep Plus until the end of the period you've paid for."
- Navbar link text: "Wandr Plus" (guests and Free users).

## 6. Out of scope (what we are NOT doing now)

- Switching monthly ↔ yearly (B4), proration, refunds on cancel.
- Free trials, coupons and promotion codes, gift subscriptions, family or team plans.
- Live mode and real payments (brief 3.9).
- Currencies other than EUR, Stripe Tax and VAT breakdowns on invoices.
- Wandr-sent billing emails (renewal reminders, payment failed, Plus ended).
- An in-app card form (Stripe Elements); everything is on Stripe's pages.
- A Wandr-built resume or cancel flow (P5: the portal does it).
- Cancellation survey, win-back offers, pausing a subscription.
- An admin view of subscriptions or payments (the Stripe Dashboard is enough).
- Automatically cancelling or refunding a duplicate subscription (P8: prevention only).
- Sharing, chat, folders, AI, comparison, alerts, PWA and Partner accounts themselves (§2, "Not built yet").

## 7. Technical plan

**Server first** (merges and goes live before the client, Definition of Done). New dependency: `stripe` (approved, architecture §23). No data migration: every `user.stripe` field is optional and the `stripe.customerId` index exists.

**Config and Stripe client**

- `config/env.js`: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`, `STRIPE_PRICE_PLUS_YEARLY`, all lazy (§22). A key starting with `sk_live_` stops the server at startup. `env.STRIPE_TEST_MODE` = the key starts with `sk_test_` (P3). `.env.example` and `testApp.js` get the four values (a fake `sk_test_` key, a test webhook secret, fake price IDs).
- `services/stripeClient.js`: the one `new Stripe(key, { apiVersion, httpClient, timeout: 8000, maxNetworkRetries: 0 })`, created on first use (missing key → 503 `PAYMENTS_UNAVAILABLE`). `httpClient` is `Stripe.createFetchHttpClient((...a) => globalThis.fetch(...a))`, so every call reaches the test fetch guard and per-test stubs. The API version is pinned. Any Stripe error becomes 503 `PAYMENTS_UNAVAILABLE` with one `[stripe]` log line (error type and code only; no IDs, emails or URLs).
- Only `services/billingService.js` imports `stripeClient` (a guard test like `tripModelGuard.test.js`).

**`services/billingService.js`** (architecture §8.1, §17)

- `syncCustomer(customerId)`: lists the customer's subscriptions (`status: 'all'`). It picks the **oldest** live one (`active`, `trialing`, `past_due`), so two live subscriptions (P8) always give the same answer. With none live, it picks the newest. It writes `stripe.{ subscriptionId, status, priceId, currentPeriodEnd, cancelAtPeriodEnd, endedAt, syncedAt }` with one `updateOne` on `stripe.customerId`. `currentPeriodEnd` is read from the subscription item (API 2025-03-31 moved it there). `endedAt` (new field) is the subscription's `ended_at`, the key for the M27a dismissal (P10). An unknown customer (e.g. a deleted account) → nothing written. Returns the user's new plan key.
- `ensureCustomer(user)`: returns `stripe.customerId`, or creates the customer with `metadata.userId` only (no email or name: Checkout asks for the email) and the idempotency key `customer-<userId>`, then saves it with a conditional `$set` on a user without one. Two parallel requests get the same Stripe customer. **Rule change:** this is the one write to `user.stripe` outside `syncCustomer`; it is not plan state. Architecture §8.1 and §17.2 get that sentence.
- `prices()`: the two price objects (`unit_amount`, `currency`, `recurring.interval`) through `cacheStore` (`stripe:prices`, TTL in `LIMITS.stripePricesCacheMinutes: 60`). Stripe has no daily quota, so this is a plain cache, not `quotaService`.
- `cancelAll(customerId)`: cancels every live subscription at once (no proration, no refund), for account deletion. Repeatable: an already-ended subscription isn't listed.

**Routes** (`routes/billing.routes.js`, mounted at `/billing`; webhook in `app.js`)

- `tripLimiter` → `verifyJWT` → new `billingLimiter` (BURST `billing`, 10 / 15 min, keyed `u:<userId>`, its own store), the same order as `/account`.
- `POST /billing/checkout { interval: 'month' | 'year', next? }`:
  - Plan check through `planKeyOf`: unverified → 403 `EMAIL_NOT_VERIFIED`; Partner → 403 `PARTNER_CANNOT_BUY_PLUS` (P15); Plus → 409 `ALREADY_PLUS`. Only `PLANS[key].canBuyPlus` goes on.
  - `next` goes through `utils/safePath.js` (the server copy of `safeNext`: shared code, so the server becomes the source of truth and the client keeps its copy plus `safeRedirect.parity.test.js`); anything unsafe becomes `/trips`.
  - `ensureCustomer`, then `checkout.sessions.list({ customer, status: 'open', limit: 1 })`. If one is open, the answer is `{ url, reused: true }` (P8, M55).
  - Otherwise it creates a Session: `mode: 'subscription'`, the price for `interval`, `customer`, `client_reference_id: userId`, `expires_at` now + 30 min (Stripe's minimum), `success_url: <origin>/billing/success?session_id={CHECKOUT_SESSION_ID}&next=<next>`, `cancel_url: <origin>/billing/cancelled?next=<next>`. `<origin>` is `CLIENT_ORIGINS[0]`, as in the email links. Idempotency key `checkout-<userId>-<interval>-<30-minute window>` against two requests at once. Two requests at once with **different** intervals can still make two Sessions (accepted, P8). Answer `{ url, reused: false }`.
  - Passing `customer` lets Stripe's one-subscription setting (P19) find an existing subscription when Wandr's copy is stale.
- `POST /billing/sync { sessionId }`: `sessionId` matches `^cs_(test|live)_[A-Za-z0-9]{1,250}$`. The server retrieves the session; unknown, or `session.customer` ≠ the user's `customerId` → 404 `CHECKOUT_SESSION_NOT_FOUND` (new, §21; the client goes to `/billing` without a message). Otherwise `syncCustomer`, answer `{ plan }`.
- `POST /billing/portal`: no `customerId` → 409 `NO_BILLING_ACCOUNT` (new, §21; the UI never offers it, M43). Otherwise a portal session with `return_url: <origin>/billing?from=portal`, answer `{ url }`. The portal uses the Dashboard's default configuration (P6).
- `GET /plans` (public, `publicTripLimiter`, mounted at `/plans`): `{ free: PLANS.free, plus: PLANS.plus, prices: { month, year } | null, testMode }`. Stripe down or no key → `prices: null`. This one endpoint covers `/plus` for guests (P11), the prices (P9) and the test notice (P3).
- **Webhook** `POST /api/billing/webhook`: `express.raw({ type: 'application/json', limit: '512kb' })` before `express.json()` in `app.js`, no rate limit. Flow as §17.2: `constructEvent` (bad signature → 400 `INVALID_SIGNATURE`, no details) → skip an `event.id` already in `StripeEvent` → for `checkout.session.completed` (subscription mode), `customer.subscription.created|updated|deleted`, `invoice.paid` and `invoice.payment_failed`, `syncCustomer(customer)` → record `StripeEvent`. A handler error → 500, Stripe retries. Placement events wait for the Partner feature.
- **New model `StripeEvent`** `{ _id: event.id, type, processedAt, expiresAt }` with a TTL index, added to `MODELS` in `scripts/sync-indexes.js`.

**`/me` billing** (§10.3): adds `interval` (`'month' | 'year' | null`, from `priceId` against the env price IDs), `currentPeriodEndDay` (`'YYYY-MM-DD'`, the Warsaw day from `utils/days.js#dayKey`, rule 9, P13) and `endedAt`. `api.me.test.js`'s exact `billing` shape is updated. Still no Stripe IDs.

**Account deletion** (`accountService`, §9.5 step 2): a `stripe` step right after `lock` calls `cancelAll` when the user has a `customerId`. If it fails twice and **this request** set the lock (the lock's `modifiedCount`), `deletingAt` is cleared and the answer is 503 `PAYMENTS_UNAVAILABLE` (M42), nothing deleted. In `finish-deletions.js` (an older lock) the step behaves like the others (`ACCOUNT_DELETION_INCOMPLETE`). A webhook for a deleted user finds no user and is ignored.

**Client** (one PR after the server is live, in commits that each pass lint, format and tests):

- `api/billing.js`: `getPlans`, `startCheckout({ interval, next })`, `syncCheckout(sessionId)`, `openPortal()`. The browser goes to the returned URLs with `window.location.assign`.
- `lib/billing.js` (pure, tested without JSX): `savePercent(month, year)` rounded down (P17); `formatPrice(amount, currency)` (`Intl.NumberFormat('en-US')`, "€2.99"); `billingState(user, plan, billing)` → `unverified | free | renewing | cancelled | pastDue`; `upgradeAction(user, plan)` → `login | verify | picker | none`; `benefitLines(PLANS.plus)` and `comparisonRows(free, plus)` with numbers filled in (`maxMembers − 1` people); `downgradeKey(billing)` for M27a.
- `AuthContext` keeps `billing` from `/me` too. It re-reads `/me` on `visibilitychange` / `focus` for **every** logged-in user (one call at a time, at most once per 30 s) and on a new `plan:changed` window event. `api/axios.js` sends that event on a 403 with `PLUS_REQUIRED`, `TRIP_FROZEN`, `TRIP_OVER_FREE_LIMIT` or `TRIP_LIMIT_OVER_FREE` (more codes as sharing, chat and AI arrive).
- **Upgrade flow:** an `UpgradeProvider` in `RootLayout` owns the one `PlanPicker` and exposes `openUpgrade()`. Every entry point renders `components/billing/UpgradeButton` ("Upgrade to Wandr Plus"), which follows `upgradeAction`: guest → `/login?next=<here>`; unverified → M11 + `ResendVerification`; Free → the picker with `next` = the current path and query. Plus and Partner never get the button.
- `components/billing/PlanPicker`: `ui/Dialog`, a bottom sheet below `sm`; radio cards (Yearly pre-selected), prices and "Save [n]%" from `/plans`, benefits from `benefitLines`, the test notice when `testMode`. "Continue to payment" goes through `hooks/useAction` (one run at a time, "Opening checkout…"). `reused` → M55 for 1.5 s, then the redirect. Errors: M42, the connection and rate-limit texts; `prices: null` → M42 and the button stays disabled. Offline (new `hooks/useOnline.js`, `navigator.onLine` + `online`/`offline` events) → disabled with "You're offline."
- **Pages and routes** (`router.jsx`):
  - `/plus` (public, `pages/PlusPage.jsx`): comparison and prices from `/plans`; the button by `upgradeAction`; Plus → "You're on Wandr Plus." + "Manage billing" (to `/billing`).
  - `/billing` (`ProtectedRoute`, `pages/BillingPage.jsx`): one state per `billingState` (§5.3). With `?from=portal` it shows "Updating…" and re-reads `/me` after 0, 2, 5 and 10 s, then drops the query.
  - `/billing/success` (`ProtectedRoute`): `hooks/useCheckoutSync(sessionId)` polls `syncCheckout` every 5 s for up to 30 s (P12): `plus` → M51 + Continue (`refreshUser`, then `safeNext(next)`); 404 → `/billing`; timeout → M52 (Check again = one more call). No `session_id` → `/billing`.
  - `/billing/cancelled`: `<Navigate>` to `safeNext(next)` with router state `{ toast: M53 }`.
- **Banners:** `PaymentFailedBanner` (M29 + Update card + ×) in `RootLayout` while `billing.paymentFailed`, dismissed in `sessionStorage` (P4). `DowngradeBanner` (M27a + ×) on My Trips while Free with `endedAt`, dismissed in `localStorage` under `downgradeKey` (P10). Neither value is sensitive.
- **Entry points built so far** (§5.6): M1 for Free (`SearchResultsPage`, `AddAttractionsPanel`), M4 / M5 / M8 on saving (`SearchResultsPage`), M27 (`TripPage`, from `access.editDeniedCode`), M27a, `/plus`, `/billing`. Navbar: "Wandr Plus" for guests and Free users; the Account page gets a "Billing" link for verified users (P16) and "Upgrade to Wandr Plus" for Free users. There is no account menu yet; the Navbar is the menu.
- **Dates:** `formatFullDate(currentPeriodEndDay)` → "Jan 15, 2027" (P13).

**Audit Group 5 item this feature takes over** (the Navbar is touched): `<Link><Button/></Link>` in the Navbar → a `Link` styled with `buttonClasses`. Mark "Navbar fixed by `feature/wandr-plus`" in audit §6; NotFound stays open.

**Docs to update with the code:** architecture §8.1 and §17.2 (`ensureCustomer` exception), §8.3 (`GET /plans`, billing routes), §9.1–§9.2 (`StripeEvent`, `stripe.endedAt`), §10.3 (`interval`, `currentPeriodEndDay`, `endedAt`), §17.1 (`next`, cancel URL, 30-minute expiry, reuse, P19), §21 (`CHECKOUT_SESSION_NOT_FOUND`, `NO_BILLING_ACCOUNT`, `INVALID_SIGNATURE`), §22 (`STRIPE_TEST_MODE` derived), §24 risk 5 (deployment checklist: failed payments → cancel, portal configuration with the login link on, one subscription per customer); the unnumbered copy (§5.5) in architecture §6 and `messages.js`.

**For the PR:** new index (TTL on `stripeevents.expiresAt`); no migration. On production the user runs `npm run indexes`, then `-- --apply`. Dashboard settings (test mode): failed payments → cancel the subscription; Customer Portal (card, invoices, cancel at period end, resume; no plan switching); "limit customers to one subscription"; webhook endpoint on Render with its secret in `STRIPE_WEBHOOK_SECRET`.

**Still to check while building:** whether Stripe sends customer emails in test mode (if not, testers are told not to expect receipts).

## 8. How to test

**Automated (server, Stripe stubbed through the fetch guard; §17.2 already covers the webhook cases):**

- `POST /billing/checkout`: verified Free → `{ url }`; unverified → 403 `EMAIL_NOT_VERIFIED`; Partner → 403 `PARTNER_CANNOT_BUY_PLUS`; Plus, cancelled-until-period-end and `past_due` → 409 `ALREADY_PLUS`; bad `interval` → 400; Stripe error → 503 `PAYMENTS_UNAVAILABLE`; return path outside the site → ignored.
- `POST /billing/sync`: own session → Plus; another user's session → no change; unknown session → no change; checkout + 7 polls + "Check again" stay under the `billing` limit (P12).
- `planKeyOf` for `active`, `trialing`, `past_due` (Plus) and `unpaid`, `canceled`, `incomplete`, `incomplete_expired` (Free).
- Counters carry over (P7): 100 searches as Plus → downgrade → `DAILY_SEARCH_LIMIT`. **[once AI]** 5 AI messages as Free → upgrade → 20 left.
- Checkout twice while the first is open → the same URL both times (P8). Two active subscriptions for one customer → the user is Plus and `syncCustomer` picks the same one every time.
- Test-mode flag: test key → notice data present; otherwise absent (P3).
- `POST /billing/portal`: Free user without a customer → refused; Stripe error → 503.
- `DELETE /account` with Plus → subscription cancelled; Stripe error → 503, user unchanged.

**Client tests:**

- Picker: Yearly pre-selected; double tap → one request; offline → disabled.
- Success page: polls every 5 s; stops at Plus (M51) or at 30 s (M52); no `session_id` → `/billing`.
- "Save [n]%" from two prices, rounded down (P17).
- Billing page renders each state in §5.3 from a mocked `/me`.
- `/me` is re-read on focus and after a plan-related 403.

**Manual (live site, Stripe CLI and test cards):**

1. Free user hits M4 → picker → Yearly → card 4242 4242 4242 4242 → success → M51 → "Continue" returns to the search page and saving works.
2. Over the Free limit (M27 on a trip): upgrade → back on the trip, editable without logging out.
3. Cancel in Checkout → back on the starting page, M53, still Free.
4. Card 4000 0025 0000 3155 (3-D Secure) completes in Checkout.
5. Cancel in the portal → M28 + M54; resume in the portal → "Renews on [date]".
6. **Renewal failure** with a Stripe test clock and card 4000 0000 0000 0341: renewal fails → `past_due`, M29 on every page, all Plus features work; advance the clock past the last retry → Free, §2.2 freeze, M27a.
7. Re-subscribe → frozen trips editable again.
8. Two tabs → "Continue to payment" in both → the second shows M55 and opens the same Checkout; pay → one subscription (P8).
9. `/plus` as guest (→ Register → back to `/plus`), unverified (M11), Free (picker), Plus ("Manage billing"). Unverified: no "Billing" menu item; `/billing` shows M11. Unverified user elsewhere → M11; Plus → no upgrade buttons anywhere.
10. Every entry point built so far in §5.6 shows "Upgrade to Wandr Plus" for a Free user: M1, M4, M5, M8, M27, account menu.
11. Stop the webhook forwarder, pay → the success page still reaches Plus through the sync.
12. Mobile 375 px and 320 px: picker, success page, billing page.
13. Delete a Plus account → subscription cancelled in Stripe at once.
14. **[once Sharing / Socket.IO / Folders / AI / PWA / Partner]** From Share (M12): upgrade → back in the sharing panel, invite works (UC-2 E1 3a); downgrade freezes sharing, chat (collaborators read-only), folders (M30); re-subscribe brings them back; M32a, M33 (Free editor, not a viewer) and the locked controls show the button; installed PWA returns from Checkout and the portal on Android and iOS; `/plus` and `/billing` as a Partner.

## 9. Progress log ← what's done, what's left

- 2026-12-15: spec drafted from brief 3.9 and architecture §2, §10, §17.
- 2026-12-15 server: `stripe` 23.3.0 (API `2026-11-18.endive`); `stripeClient` + `billingService` (`syncCustomer`, `ensureCustomer`, `createCheckout` with open-session reuse and idempotency, `syncCheckout`, `createPortal`, cached `prices`, `cancelAll`, `handleWebhook`); routes `/billing/checkout|sync|portal`, webhook before `express.json()`, public `GET /plans`; `billingLimiter` per user; `StripeEvent` model (TTL, in `sync-indexes`); `/me` billing `interval`, `currentPeriodEndDay`, `endedAt`; account deletion cancels subscriptions (Stripe down → 503, lock lifted); `utils/safePath.js` + client parity test; a live key stops the server. Tests: checkout by role, P8 reuse, sync, portal, `/plans`, P12 limit, webhook (signature, sync, duplicates, out of order, retries), deletion, P7 carry-over. Architecture §8.1, §8.3, §9.2, §10.3, §17, §21, §22, §24 updated.
- 2026-12-15 client: plan picker (one `UpgradeProvider` in the layout, `UpgradeButton` everywhere: M1 for Free, M4/M5/M8 on saving, M27, M27a, Add attractions, `/plus`, `/billing`, Account page "Plan"), `/plus`, `/billing` (every §5.3 state, "Updating…" after the portal), `/billing/success` (`useCheckoutSync`: every 5 s, 7 calls, "Check again"), `/billing/cancelled` (M53 toast on the starting page), M29 banner (sessionStorage), M27a banner (localStorage, by `endedAt`), `/me` re-read on focus (at most once per 30 s) and after plan-related 403s (`plan:changed`). Copy in architecture §6.13 and `messages.js`; pure logic in `lib/billing.js` with tests. Navbar: "Wandr Plus" for guests and Free (from `sm` up when logged in), `<Link><Button/>` fixed.
- 2026-12-16: the **[once Socket.IO]** criteria are built by `feature/group-chat`: `syncCustomer` sends `chat:state`, open chats switch at once, and the trip page reads the trip again so editors get M26 without a reload.
- 2026-12-16: the **[once Sharing]** criteria were built by `feature/trip-sharing`: **Upgrade to Wandr Plus** on M12 and M24 (`SharePanel`), sharing unfreezes after re-upgrading, `SHARING_FROZEN` in `PLAN_CHANGE_CODES` (`CHAT_READ_ONLY` added by `feature/group-chat`). Still waiting: **[once AI]** (`AI_FREE_SCOPE`, M32/M33), **[once Folders]**, **[once Compare]**, **[once Alerts]**, **[once PWA]**, **[once Partner]**.
- 2026-12-16: the **[once AI]** criteria are built by `feature/ai-assistant`: 25 messages after upgrading without logging out, counters carry over, **Upgrade to Wandr Plus** on M32, M32a and M33 (Free editor), `AI_FREE_SCOPE` / `AI_EDITORS_WITH_PLUS_ONLY` in `PLAN_CHANGE_CODES`. Still waiting: **[once Folders]**, **[once Compare]**, **[once Alerts]**, **[once PWA]**, **[once Partner]**.
- 2026-12-16: the **[once Folders]** criteria are built by `feature/folders`: folders come back after upgrading without logging out (My Trips reloads on a plan change), M30 in the M27a banner when the user has folders, the locked **New folder** opens M74 with **Upgrade to Wandr Plus**. Still waiting: **[once Compare]**, **[once Alerts]**, **[once PWA]**, **[once Partner]**.
- 2026-12-17: the **[once Compare]** criteria are built by `feature/comparison`: the locked **Compare** on My Trips opens M77 with **Upgrade to Wandr Plus**, `/compare` shows M77 off Plus, and comparison works again after upgrading without logging out (the page reads the plan from `/me`). Still waiting: **[once Alerts]**, **[once PWA]**, **[once Partner]**.
- 2026-12-17: the **[once PWA]** criteria are built by `feature/pwa`: Checkout and the portal open with `window.location.assign` and return to `/billing/success` or the `next` path, all inside the app's scope `/`, so the installed app gets them back. Still waiting: **[once Alerts]**, **[once Partner]**.
- 2026-12-17: the **[once Alerts]** criteria are built by `feature/forecast-alerts`: the locked **Forecast alerts** switch (Plus badge) opens M86 with **Upgrade to Wandr Plus**; after upgrading the switch unlocks without logging out (the trip page reads `alerts.canToggle` from `GET /trips/:id`). Still waiting: **[once Partner]**.
- 2026-12-17: Featured placements were cut on 2026-12-17 before they were built (`feature/partner-reports`): no placement webhook events. The **[once Partner]** items are built by `feature/partner-reports`; `/billing` redirects a Partner to `/reports` (there is no Partner panel).
