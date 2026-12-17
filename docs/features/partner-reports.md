# Partner accounts and planning-trend reports

**Status:** done.
**Priority:** Low
**Risk level:** light
**Uses shared modules:** PLANS (the `partner` plan; new `LIMITS.reports`); the `requireVerified` and `requireAccountType('partner')` guards (architecture §13.2); quotaService only through the existing `GET /geocode` for the city picker; emailService only through the existing verification email (priority 1). Not `can()` (reports are checked by account type, not by trip), not the Stripe webhook (Partners pay nothing).

## 1. Goal

Tourism offices and attractions want to know when travellers plan to visit their city, and how that changes over time. Wandr already logs every search anonymously (brief 3.13), so it can show this without collecting anything new. A Partner account turns that log into a report they can read and download as PDF or CSV.

For the business, reports are now the only Partner feature. Featured placements were cut on 2026-12-17, so the Partner account is free and brings no revenue; Wandr Plus is the only income. The value for the thesis is a second customer group and the anonymous data pipeline (logging → daily counts → report → export).

## 2. Use cases

- Brief §3.13 Planning-trend reports ("Partners can export reports for any city and period as PDF or CSV").
- Brief §3.8, only its account part: the separate "Register as a partner" sign-up, a Partner account has no trips and confirms its email before using Partner features. Everything about placements is cut.
- Architecture §1.1, §1.2 (account types), C1 (unverified Partner), C2 (Partners can't join trips, copy or buy Plus), §9.2 (SearchLog, SearchDaily), §11.3 (when a search is counted).
- Decisions B8 (reports for any city, separate sign-up) and O1. The placement parts of B8 and O2 are retired.

**Who can do what**

| Account type      | Register as a partner | Reports page and exports | Search destinations | Public link page |
| ----------------- | --------------------- | ------------------------ | ------------------- | ---------------- |
| Guest             | ✓                     | — login page             | ✓ (guest limit)     | ✓                |
| Unverified Partner | —                    | — M91                    | — M93               | ✓, no copy (M18) |
| Partner           | —                     | ✓ any city               | — M93               | ✓, no copy (M18) |
| Free, Plus, Admin | — (log out first)     | — M92                    | ✓ (own plan)        | ✓                |

A Partner still can't save, join or copy trips, rate, chat, use the AI assistant or buy Plus (C2, ratings spec). **New:** a Partner can't search destinations either (reports only, decided 2026-12-17).

## 3. Acceptance criteria

**Partner sign-up**

- [ ] The register page shows the link "Registering for an attraction or tourism office? **Register as a partner**", which opens `/register-partner`.
- [ ] The partner form asks for **Organisation name** (required, 2–100 characters, trimmed; `LIMITS.organisationNameMaxChars`), **Email**, **Password** (same rules as user sign-up) and the 18+ / Privacy Policy checkbox (NFR-G4).
- [ ] When the form is sent, then a Partner account is created (`accountType: 'partner'`, never changes) and the verification email goes out exactly as for users (priority 1, 24 h link, same resend limits).
- [ ] An email that already has any account, user or Partner, shows the existing "That email is already registered. **Log in instead.**"
- [ ] Every rule is checked on the server; the organisation name limit comes from `LIMITS`, never hard-coded.

**Verification and login**

- [ ] An unverified Partner sees the banner "Confirm your email to see reports. We sent a link to [email]." (the not-sent variants follow the user banner, §5.4).
- [ ] After confirming, the page shows "Your email is confirmed." with **Go to reports** (users keep **Go to my trips**).
- [ ] After login, a Partner lands on `/reports` unless a safe `next` path says otherwise.
- [ ] A Partner's navbar shows **Reports**, the organisation name (opens Account, like a user's display name) and **Log out**. No search bar, My Trips, Wandr Plus or billing links.

**Partner can't search**

- [ ] When a Partner opens the home or search page, then M93 shows with **Go to reports** instead of the search bar and results.
- [ ] `GET /attractions` from a Partner token is refused (403 `PARTNER_NO_SEARCH`), nothing is counted and nothing is logged to SearchLog. This holds for an unverified Partner too (the server checks `accountType`, not the plan key, because `planKeyOf` gives `unverified` before `partner`). PLANS `partner.searchesPerDay` is 0.
- [ ] A Partner can still open a public trip link; it looks as it does for a guest, and **Save a copy** shows M18.

**Choosing a city and period**

- [ ] The reports page has a city field that uses the existing geocoding (`GET /geocode`): the Partner types, picks a result (name, region, country), and the report is requested by that result's `placeId`.
- [ ] Choosing a city in the picker never counts as a search and is never logged to SearchLog.
- [ ] Period presets: **Last 7 days**, **Last 30 days** (default), **Last 90 days**, **Custom**. Every period is whole Warsaw days and ends **yesterday**, so today's partial count is never shown.
- [ ] **Custom** shows **From** and **To** dates. The range is at most 12 months (`LIMITS.reports.maxDays`, 366), starts no earlier than the first day with logged data, and ends no later than yesterday. Invalid ranges show M94–M94c and **Show report** stays disabled.
- [ ] The city and period are in the page address (`/reports?place=…&name=…&region=…&country=…&from=…&to=…`), so a reload or a bookmark opens the same report.

**The report**

- [ ] The report header shows the city, region and country (from the geocoding result), the period ("Nov 17 – Dec 16, 2026") and "Data available from [date]".
- [ ] A summary line shows **Total searches**, **Daily average** (total ÷ every day of the shown period, days with 0 included, one decimal) and **Busiest day** with its date and count (the earliest one if several tie).
- [ ] **Searches over time:** a bar chart with a table under it. It shows each day for periods up to 31 days, each week (Monday–Sunday) up to 92 days, and each month above that. A week or month cut by the period edge is labelled with its real dates. Days with no searches show 0.
- [ ] **When travellers plan to go:** a bar chart with a table under it, showing searches by month of travel ("Jan 2027"), oldest month first, each with its share of the period's total (whole percent). Searches made without travel dates are the last row, **No dates**, so the shares add up to 100% of all searches.
- [ ] A note under the report explains the numbers: "A search counts once per person, place and travel dates each day. Searches are anonymous: Wandr stores no names, accounts or IP addresses with them."
- [ ] When the city has no searches in the period, then the summary shows 0 and the charts are replaced by M97.
- [ ] All counts come from daily counts (SearchDaily), never from raw searches, so reports keep working after raw searches are deleted at 30 days.

**Exports**

- [ ] **Download PDF** and **Download CSV** export exactly the report on screen: the same city, period and grouping.
- [ ] The PDF shows Polish and other non-English letters correctly ("Wrocław"), in names from geocoding and in the organisation name.
- [ ] The PDF has the Wandr name, the title "Planning-trend report", "Prepared for [organisation name]", the city, period, generation date, summary, both charts with their tables, and the note.
- [ ] The CSV is one UTF-8 file with a header row `city,country,section,period,searches`. `section` is `searches_by_day` (always one row per day, whatever the on-screen grouping) or `travel_month`. Dates are ISO (`2026-12-14`, `2027-01`); searches without travel dates are the `travel_month` row with period `none`.
- [ ] File names: `wandr-report-[city]-[from]-[to].pdf` / `.csv`, with the city as lower-case ASCII letters, digits and hyphens.
- [ ] Text that comes from geocoding or the organisation name is escaped in the CSV, so a cell starting with `=`, `+`, `-` or `@` can't run as a formula in Excel.

**Account page (Partner)**

- [ ] The Partner account page shows the email status, **Organisation name** (editable, same rules as sign-up), change password and delete account. No plan or billing section.
- [ ] Deleting a Partner account uses the existing Partner confirmation ("Your account will be deleted. This can't be undone."). Reports were never stored, so nothing else is deleted.

## 4. Edge cases and errors

| Case | Behaviour |
| --- | --- |
| **Empty data:** city never searched, or no searches in the period | Summary 0, M97 instead of the charts. Exports still work: the PDF shows M97, the CSV has daily rows with 0 and no travel-month rows |
| **Only searches without dates** | Travel-month table has the one row **No dates**, 100% |
| **Partner searches from before this feature** (Partners could search, 60 a day, until it ships) | They stay in the daily counts. Accepted: few, and anonymous like every other search |
| **Period starts before data exists** | Presets are cut to the first data day and the header says so ("Nov 1 – Dec 16, 2026 · Data available from Nov 1, 2026"); Custom shows M94a |
| **Searches without a city ID** (old links with coordinates only, `ll:` keys) | Not in any city report. Accepted: only cities picked through geocoding have an ID |
| **Same city, different place** (a district or a neighbouring town has its own geocoding ID) | Counted separately. The picker shows region and country so the Partner can pick the right one |
| **Network error (no response)** | "Connection failed. Check your internet and try again."; the chosen city and period stay |
| **Report can't load (5xx)** | M95 with **Try again**; the form stays filled in |
| **Export fails** | M96; the report on screen stays |
| **Invalid input in the address** (bad dates, range over 12 months, unknown `placeId` format, name over 100 characters) | Server answers 400 `VALIDATION_ERROR`; the page shows the form with the default period and no report |
| **Burst limit** (new `reports` limiter, per user, not per IP, like `billing`) | "Too many requests. Try again in 15 minutes." |
| **Geocoding budget used up** | Cities already in the cache still appear in the picker; a new one shows M37a. A report opened from its address works, because the report itself uses only the database |
| **Geocoding down** | M37 in the picker; reports opened from their address still work |
| **Email budget used up at sign-up** | The account is created; the banner shows M41 (same as users, C20) |
| **Guest opens `/reports`** | Login page, then back to the same report (through `safeNext`) |
| **Unverified Partner opens `/reports`** | M91 with **Resend verification email**; no data is sent |
| **User account (Free, Plus, admin) opens `/reports`** | M92 with **Go to my trips**; the server refuses with 403 `PARTNER_ONLY` |
| **Partner calls a trip, rating, AI, billing or search route directly** | Refused by the existing guards (`PARTNER_NO_TRIPS`, `PARTNER_CANNOT_BUY_PLUS`, ratings refusal) and the new `PARTNER_NO_SEARCH` |
| **Partner opens a public trip link** | Shown as for a guest; **Save a copy** → M18 |
| **Logged-in user visits `/register-partner`** | "You're logged in as [email]. Log out to register a partner account." with **Log out** |
| **Plan limit reached** | None: reports have no daily limit (database only, no provider quota). Only the burst limiter applies |
| **Plan downgraded** | Doesn't apply: a Partner has no paid plan, and a user can't become a Partner or the other way round |
| **Inflated counts** (someone sends fake searches for a city) | Accepted risk (architecture §24 risk 12): each fake search uses the sender's own daily limit |
| **Long city or organisation names** | Wrap in the header and the PDF; never cut in the CSV |
| **Mobile screen** (320–375 px) | Form fields stack; charts fit the width; tables scroll sideways inside their own box, not the whole page; download buttons full width |
| **Accessibility** | Every chart has its table, and the chart has a text summary ("Searches by day, Nov 17 to Dec 16, total 412"); the period presets are a radio group; dates in the tables are text, not only in the chart |
| **Daylight-saving change inside the period** | Days are Warsaw days (`utils/days.js`), so no day is doubled or lost |

## 5. Interface and copy

### 5.1 Register as a partner (`/register-partner`)

- Title: **Register as a partner**
- Subtitle: "For attractions and tourism offices. See how often travellers search for your city and when they plan to go."
- Fields: **Organisation name** (placeholder "e.g. Wrocław Tourist Office") · **Email** · **Password** · checkbox (existing 18+ / Privacy Policy text)
- Button: **Create partner account** (Creating account… while waiting)
- Footer link: "Planning a trip? **Register as a traveller**"
- On the user register page: "Registering for an attraction or tourism office? **Register as a partner**"

### 5.2 Reports page (`/reports`)

- Title: **Planning-trend reports**
- Subtitle: "Anonymous search data for any city on Wandr."
- City field: label **City**, placeholder "Search for a city"
- Period: group label **Period** · **Last 7 days** · **Last 30 days** · **Last 90 days** · **Custom** · **From** · **To**
- Button: **Show report** (Loading… while waiting)
- Before a city is chosen: "Choose a city to see its report."
- Header, one line each (no separator dots, changed 2026-12-17): [City], [Region], [Country] / [period] / Data available from [date]
- Summary, three boxes (label above the value): **Total searches** [n] / **Daily average** [n.n] / **Busiest day** [date] ([n])
- Sections: **Searches over time** (sub-label: By day / By week / By month) · **When travellers plan to go**
- Table headers: **Date** / **Week** / **Month** · **Searches** · **Travel month** · **Share**
- Travel-month row for searches without dates: **No dates**
- Note: "A search counts once per person, place and travel dates each day. Searches are anonymous: Wandr stores no names, accounts or IP addresses with them."
- Buttons: **Download PDF** · **Download CSV** (Preparing… while waiting)

### 5.3 PDF

- One line each, no separator dots (changed 2026-12-17): "Wandr" (small, above the title) / "Planning-trend report" (title) / "Prepared for [organisation name]" / "Generated [date]"
- Then the on-screen header and summary (three columns), both sections with tables, and the note.

### 5.4 Messages

Reused word for word: M18, M37, M37a, M41, M43, M45 (end before start), "Connection failed. Check your internet and try again.", "Too many requests. Try again in 15 minutes.", "That email is already registered. **Log in instead.**", "Your email is confirmed.", **Resend verification email**, the Partner delete confirmation (§6.11).

New (**New**, please review; to be added to architecture §6 as §6.22 and to `messages.js`; follows the last ID, M90):

| ID   | When | Text |
| ---- | ---- | ---- |
| M91  | Unverified Partner opens reports — **Resend verification email** | Confirm your email to see reports |
| M92  | User account opens `/reports` (`PARTNER_ONLY`) — **Go to my trips** | Reports are available to partner accounts. |
| M93  | Partner on the home or search page (`PARTNER_NO_SEARCH`) — **Go to reports** | Partner accounts can't search destinations. To plan trips, register a separate traveller account. |
| M94  | Custom range over 12 months | Choose a period of up to 12 months. |
| M94a | Custom start before the first data day | Reports start on [date]. Choose a later start date. |
| M94b | Custom end today or later | Choose an end date up to yesterday. |
| M94c | Custom date missing | Choose both dates. |
| M95  | Report can't load — **Try again** | Couldn't load the report. |
| M96  | Export failed | Couldn't create the file. Try again in a moment. |
| M97  | No searches in the period | No searches for [city] in this period. |
| M98  | Organisation name empty | Add your organisation's name |
| M98a | Organisation name too long | Organisation names can be up to [n] characters |
| —    | Banner, unverified Partner (email sent / not sent) | Confirm your email to see reports. We sent a link to [email]. · Confirm your email to see reports. We couldn't send the link to [email] yet. |
| —    | Confirmed page button, Partner | **Go to reports** |
| —    | Logged-in user on `/register-partner` — **Log out** | You're logged in as [email]. Log out to register a partner account. |

**Removed with placements:** the second half of M11 ("Confirm your email to buy a featured placement"), M31b, all of §6.8.

## 6. Out of scope (what we are NOT doing now)

- Featured placements and everything tied to them: Partner checkout, admin approval, refunds, the 3-per-city limit, the reminder email, the "Sponsored" label and marker, impressions and clicks (cut 2026-12-17).
- Charging for reports, or any Partner payment.
- Comparing with the previous period, rankings of top cities, several cities in one report.
- Attractions in reports (which places people look at or save), ratings in reports, trip or AI data in reports.
- Scheduled or emailed reports; saving reports in Wandr.
- Turning a user account into a Partner account or back; several people sharing one Partner account; checking that the organisation is real.
- Searching destinations from a Partner account.
- Showing today's partial count.
- A Partner panel in the admin area (the admin panel keeps only usage per budget).

## 7. Technical plan ← filled in by Claude Code

**Decided (2026-12-17):**

- **Organisation name:** a new `User.organisationName` (Partners only, required, trimmed, 2 – `LIMITS.organisationNameMaxChars` = 100, can't be cleared). `displayName` stays for chat and is not used for Partners. Sent in `publicUser`, editable through `PATCH /account` for Partners only (a user sending it → 400 `VALIDATION_ERROR`).
- **`travelMonth`** is the month of the **start** date (`searchCounter.js`: `start.slice(0, 7)`); searches without dates are stored as `'-'` and shown as **No dates** / CSV period `none`.
- **First data day:** the earliest `day` in SearchDaily (one read on the unique index), sent by `GET /reports/range` → `{ firstDay, lastDay }` (decided 2026-12-17), which the page loads first for M94a. Logging started on 2026-12-14 (`feature/search-limits`).
- **PDF:** made on the server with `pdfkit` (new dependency, approved 2026-12-17): `GET /reports?format=pdf` builds it from the same report object as JSON and CSV, so the numbers match by construction. Charts are drawn as bars, not screenshots. Its standard fonts can't show "ł", so a TTF font (Inter, SIL OFL) is embedded from `server/assets/fonts/`.
- **No dates:** a last travel-month row; shares are of all searches in the period.

**Server:**

- **`POST /auth/register-partner`** (listed in architecture §8.3, not built yet): `registerLimiter` (shared with `/register`), fields `organisationName`, `email`, `password` (`passwordField`), `termsAccepted: true`; creates `accountType: 'partner'` and sends the verification email exactly as `/register`. A duplicate email of either type → the existing 409.
- **PLANS:** `partner.searchesPerDay: 0`; `canBuyPlacement` and `LIMITS.placement` removed (done in the clean-up below). New `LIMITS.reports: { maxDays: 366 }` and `LIMITS.organisationNameMaxChars`, both in `/me` `plan.fixed`.
- **`GET /attractions`:** a new guard after `optionalAuth`, before the validator and `countSearch`: `req.user?.accountType === 'partner'` → 403 `PARTNER_NO_SEARCH` (checks the account type, so an unverified Partner is refused too). Nothing counted, no SearchKey, no SearchLog.
- **`GET /reports?place&name&region&country&from&to&format`:** `tripLimiter` (per IP) → `verifyJWT` → `reportsLimiter` (per user, `BURST.reports` 60 / 15 min) → `requireAccountType('partner')` (new `DENIED.partner` → 403 `PARTNER_ONLY`; admins are users, so they get it too; checked before `requireVerified`, so an unverified user gets M92, not M91) → `requireVerified`. `region` and `country` are sent by the page for the header and exports (decided 2026-12-17). Validate `place` digits ≤ 12, `name`/`region`/`country` 1–100 without control characters (`region`, `country` optional), ISO dates, `from` ≤ `to`, range ≤ `LIMITS.reports.maxDays`, `to` ≤ yesterday (Warsaw, `utils/days.js`); a `from` before the first data day is moved up to it (presets), the client shows M94a for Custom; `format` `json | pdf | csv` (default `json`). One read of SearchDaily for `placeKey = om:<place>`; grouping (day ≤ 31 days, week ≤ 92, month above) is chosen on the server. Pure report logic (`utils/report.js`: days, buckets, summary, shares, CSV cells, file names) is tested without a database; `services/reportService.js` is the only reader of SearchDaily for reports; `services/reportExport.js` builds CSV and PDF; PDF texts in `utils/reportText.js` (the client copies them with a parity test).
- **CSV:** UTF-8 with BOM; cells starting with `=`, `+`, `-`, `@` get a leading `'`; `Content-Disposition` with the file name from §3, exposed by CORS (`exposedHeaders` in `app.js`).
- **Index:** reports read by `placeKey` and a day range, so SearchDaily needs `{ placeKey: 1, day: 1 }` (new; listed in the PR, built with `npm run indexes -- --apply`).

**Client:** `/register-partner` page, `/reports` lazy route behind `ProtectedRoute` (guest → login with `next`), Partner navbar, M93 on Home and the search page, Partner branches of `VerifyBanner`, the confirmed page and the account page, the organisation name in the privacy page's account data (requirements §6.2 already lists it), `lib/messages.js` with architecture §6.22 in the same commit. Report period and grouping logic pure in `lib/reports.js`.

**Picked up from other specs (`[once Partner]` in `wandr-plus.md`):** a Partner never sees an upgrade button; `/plus` shows the Partner note with no button (C2); `/billing` redirects a Partner to `/reports` (was "the Partner panel"); manual check 14 (`/plus` and `/billing` as a Partner). From `email-verification.md`: Partner registration reuses the verification flow.

**Clean-up after the cut (this branch):** nothing of placements was built (no `Placement` model, `/placements/*`, `/admin/placements/*`, `STRIPE_PRICE_PLACEMENT`, maintenance job or placement webhook code). Removed: `canBuyPlacement`, `LIMITS.placement`, the placement messages (M11 second half, M31b, §6.8) and the `buyPlacement` error context; placement text in the privacy page, requirements and architecture; the `[once Placements]` items in `ratings.md` and the waiting placement notes in `search-limits.md`, `account-settings.md`, `forecast-alerts.md` and `wandr-plus.md`. The hourly maintenance workflow is no longer planned.

## 8. How to test

- **Accounts:** guest, unverified Partner, Partner, Free, Plus, admin.
- **Server tests (mocked providers):** partner sign-up (fields, duplicate email across both account types, organisation name limits); Partner refused on `/attractions` with nothing counted or logged; `/reports` refused for guest (401), unverified (403), user and admin (403 `PARTNER_ONLY`); validation (13-month range, start before data, end today, bad `place`); aggregation by day, week and month with empty days as 0; travel-month shares add up to 100% (±1 from rounding); CSV has one row per day and escapes a formula-like city name; PDF and CSV match the JSON numbers.
- **Days:** a period across the last Sunday of March and October gives the right number of days.
- **Client tests:** grouping label by period length; M94–M94c on the custom range; address restores the report after reload; M91–M93, M95–M97 by code.
- **Manual:** register a partner → verify → land on reports; search for a city logged in as a user, then see it in the next day's report; open a report for a city never searched (M97); download both files and open the CSV in Excel; 320 px phone; keyboard-only pass of the picker and period; a Partner opening a public trip link and trying **Save a copy**.

## 9. Progress log ← what's done, what's left

- 2026-12-17: spec written (draft).
- 2026-12-17 server: `User.organisationName`, `POST /auth/register-partner` (shared register logic and limiter), `PATCH /account` `organisationName` (Partners only), `refusePartnerSearch` on `/attractions` (`PARTNER_NO_SEARCH`, unverified Partners too; `partner.searchesPerDay` 0), `GET /reports/range` and `GET /reports` (JSON, CSV, PDF with `pdfkit` and Inter), `reportsLimiter`, `LIMITS.reports` / `organisationName*` in `/me` `plan.fixed` and `/plans` `fixed`, CORS exposes `Content-Disposition`. New index `searchdaily` `{ placeKey: 1, day: 1 }`. Architecture §6.22 with M91–M98a and the PDF labels (also in `messages.js`). 844 server tests.
- 2026-12-17 client: `/register-partner` (`RegisterPartnerPage`, limits from `/plans` `fixed`, logged-in note with **Log out**) and the link on `/register`; `/reports` (`ReportsPage`, `components/reports/`: city picker over `/geocode` on **Find**, period radio group with Custom, report view with bar charts, text summaries, tables that scroll in their own box, M97, downloads through axios with the server's file name); pure `lib/reports.js` (presets cut to the first data day, M94–M94c, the address, M98/M98a, `landingPath`) and `lib/reportText.js` (copy of the server's, parity test); Partner navbar, M93 on Home and the search page, Partner banner and **Go to reports**, login lands on `/reports`, Organisation name on the account page, `/billing` → `/reports` (and an unverified Partner no longer sees M11 there), privacy page.
- 2026-12-17 `fix/report-separators-and-layout`: no separator dots in the report: the PDF puts "Wandr", the title, "Prepared for …" and "Generated …" on separate lines, the period and "Data available from …" on separate lines (PDF and screen), and the PDF summary in three columns; PDF bars centred in their slots. `REPORT_TEXT` splits into `BRAND`, `TITLE`, `PREPARED`, `GENERATED` (server and client copy).
