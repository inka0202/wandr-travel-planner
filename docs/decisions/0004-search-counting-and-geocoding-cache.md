# 0004. Searches counted at /api/attractions; geocoding stays on the server under quotaService

- **Status:** accepted, implemented (`feature/search-limits`, December 2026)
- **Date:** 2026-11-30
- **Builds on:** [0003](0003-forecast-from-browser.md) (forecast from the browser), which stays as
  it is
- **Context:** the brief (§1 business model, Open-Meteo paragraph), UC-1 steps 3–6 with
  exceptions E5–E9, UC-4 step 6

## Why

The brief adds a daily search limit per plan (guest 30 per IP, unverified 30, Free 60, Plus 150,
Partner 60), and the server needs one place to count a search. The forecast comes from the browser (0003), and
opening `/search` directly or reloading it never geocodes. So `GET /api/attractions` is the only
server call that every search makes, and that is where a search is counted.

0003 kept geocoding on the server with a 7-day cache, but that cache is in server memory: it is
lost on every Render restart, and "not found" results are never cached (audit §6, Group 4).

## Decision

### 1. Geocoding stays on the server, under quotaService

- `GET /api/geocode` keeps calling Open-Meteo from the server, as 0003 decided. The SearchBar
  still takes the first match.
- It moves onto quotaService: its own burst limiter (per IP), then the cache, then the global
  daily budget. Geocoding is not a search, so it has no per-user daily limit and is never counted.
- **The cache moves to MongoDB** (TTL index), so it survives Render restarts and is shared by all
  users. Found places are kept for 7 days, as today. **"Not found" results are cached too**, for a
  shorter time, so repeated misspellings don't go upstream.
- The cache key is the trimmed, lower-cased query, as today. Cache entries hold no user ID or IP.
- Errors: no match → 404 `GEOCODE_NO_RESULTS` → UC-1 E8; burst limit → 429 `RATE_LIMITED` →
  UC-1 E9; Open-Meteo down, limiting us (429) or the daily budget used up → 5xx → UC-1 E7. All of
  them keep the search bar filled in.

### 2. Where and how a search is counted

- A search is counted in `GET /api/attractions`, **before the cache lookup**, so searches served
  from the cache count too. Over the limit, the request stops there: nothing is fetched from the
  cache or OpenTripMap.
- **Guests are counted per IP, accounts per account.** A missing or invalid token on this route
  means "guest"; it never returns 401, because the client logs the user out on any 401. A guest
  who registers starts a new count that day; this is intended.
- **The guest's IP is never stored.** The counter keeps a keyed hash of it (HMAC-SHA-256) with a
  secret from a new server env variable, `SEARCH_IP_HASH_KEY` (`docs/requirements.md` D6). The
  variable is added to `.env.example` and the startup check in `config/env.js` together with the
  feature. Changing the key only resets that day's guest counts.
- A search counts **once per subject + location rounded to 2 decimals + start date + end date +
  day in `Europe/Warsaw`**. Reloading the results or going back to them doesn't count again, and a
  search already counted today is still allowed after the limit is reached.
- Order on the route: burst limiter (per IP) → identify the subject → daily limit check and count
  → cache → OpenTripMap.
- The counter is stored in MongoDB, not in server memory, and the count is atomic, so parallel
  requests can't go over the limit. Each entry expires at the next midnight in `Europe/Warsaw`
  (a TTL index on its expiry time), so it is kept for at most 24 hours.
- **Opening a saved trip never counts.** The trip page shows the attractions stored in the trip
  and doesn't call `/api/attractions`. Searching for attractions to add while editing a trip
  (UC-4 step 6) is a search and counts.

### 3. What the search page shows

- The forecast request may start at the same time as the attractions request. **The page waits
  for the attractions response** before showing the weather and the map, so an over-limit user
  never sees the page appear and then disappear.
- **Only a limit error hides the page:**
  - daily limit → a distinct code (for example 429 `DAILY_SEARCH_LIMIT`) → only the UC-1 E5
    message ("You have reached today's search limit. It resets at midnight (Warsaw time).") with the option for
    the user's plan (Register, Resend verification email, Upgrade);
  - burst limit → 429 `RATE_LIMITED` → only the UC-1 E9 message ("You're searching too fast.
    Wait a few minutes and try again."). The burst limiter runs first, so it doesn't use up the
    daily limit.
- **Any other attractions error** (OpenTripMap down, timeout, daily budget used up, 5xx) still
  shows the weather and the map, with the attractions error in the list (UC-1 E6). "Save trip"
  stays available.
- A weather error still never hides the map, the attractions or "Save trip" (0003).

## Options considered

| Option                                          | Why not (or why)                                                                                                                                                            |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Geocoding on the server, cache in MongoDB**   | **Chosen.** One shared cache: a popular city is fetched once for all users, and the cache survives restarts. The text users type isn't sent from their IP to a third party. |
| Geocoding in the browser                        | Avoids Render's shared IP, but every search sends one request from the user's browser with no shared cache. Kept as the fallback 0003 already names.                        |
| Geocode through OpenTripMap (`/places/geoname`) | Not verified (the docs weren't reachable), and it would spend the attractions quota.                                                                                        |
| Count searches at geocoding                     | Opening `/search` directly or reloading it never geocodes, so it would undercount.                                                                                          |
| A separate `POST /api/searches`                 | One extra request per search, and `/api/attractions` would still need its own check so it can't be called around the limit.                                                 |
| Hide the page on any attractions error          | Contradicts UC-1 E6: an OpenTripMap outage would also hide the weather and the map, which still work.                                                                       |

## What we give up

- **Geocoding still depends on Render's shared outbound IPs.** Open-Meteo limits per IP, so
  other customers' traffic can use up the limit (the cause of 0003). The MongoDB cache lowers our
  calls, but can't prevent that. If it happens, UC-1 E7 is shown.
- **The search limit doesn't protect the forecast.** The forecast comes from the browser and the
  server can't count it (0003). The limit protects OpenTripMap, geocoding and server load; for the
  weather it is a product limit, not quota protection.
- **Privacy:** a counted search is stored with the user ID or a keyed hash of the guest's IP,
  plus place and dates, until the next midnight in Warsaw. This is personal data, kept apart from
  the anonymous search log (brief §3.13); `docs/requirements.md` covers it (§6.2, D6).
- Users behind one shared NAT (offices, carrier CGNAT) share the guest search limit of 30.

## Revisit when

- **The log shows `open-meteo-geocode` with a 429:** move geocoding to the browser, as 0003
  already says. Counting stays at `/api/attractions`, so the search limit doesn't change.
- Guests behind shared IPs hit the 30-search limit in normal use: count guests by something other
  than IP, or raise the guest limit.
