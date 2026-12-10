# 0005. Forecasts for alerts are fetched by the GitHub Actions runner; `GET /api/weather` is removed

- **Status:** accepted; `GET /api/weather` and `getForecast` removed in `chore/quota-service`. The alert job itself comes with the alerts feature
- **Date:** 2026-12-03
- **Supersedes:** part of [0003](0003-forecast-from-browser.md): "`GET /api/weather` stays … for
  future server-side jobs" and its "Revisit when" plan for server-side weather. The rest of 0003
  (the forecast in the browser) stays as it is.
- **Context:** daily forecast alerts (brief §3.12), `docs/architecture.md` §20

## Why

Forecast alerts are the first background job that needs weather. Fetching it from Render is
unreliable: Open-Meteo limits requests per IP (10,000 a day), Render's outbound IPs are shared,
and other apps use up that limit first, so the server gets 429 "Daily API request limit
exceeded" on most days (the evidence is in 0003). Server-side jobs need an IP whose quota isn't
used up by others: a paid key or a different host.

Render's free plan has no cron, so the jobs already run on GitHub Actions (architecture §20). The
runner is a different host with its own outbound IP, and the call costs nothing.

## Decision

- **The runner fetches the forecasts.** `alerts.yml` runs daily: it asks the server for the
  locations (`GET /jobs/alerts/locations`, no user data), fetches one forecast per location from
  Open-Meteo with the same `FORECAST_PARAMS` (about 1 request per second, failures skipped), and
  sends them back (`POST /jobs/alerts/forecasts`). The server validates each forecast like the AI
  forecast (architecture §19.1) and decides what to alert.
- **`GET /api/weather` and the server's `getForecast` are removed.** The route has had no client
  callers since 0003, anyone can call it, and each call spends the exhausted Render quota outside
  quotaService. The upstream-block plan in 0003 ("Revisit when") is dropped with it.
- **`server/src/utils/forecast.js` and `weatherCodeMap.js` stay**, pure as before: the client
  parity test, the AI forecast check and the alert job use them.
- This is the second exception to "every external call goes through the server" (0003), and like
  the first it is recorded here. The runner's job scripts print only counts, never response bodies,
  IDs or emails, because the repository's Actions logs are public.

## Options considered

| Option                                                    | Why not (or why)                                                                                                                         |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Runner fetches the forecast**                           | **Chosen.** A different IP from Render's, no cost, and the job host already exists. A failed day is skipped.                              |
| Server fetches through `getForecast` (0003's plan)        | Render's shared IP is exhausted most days, so alerts would fail most days. Needs the upstream block and a forecast budget on top.         |
| Server with a paid Open-Meteo key                         | Works and is one code path, but costs money and the free tier is non-commercial anyway (0003). Revisit when weather moves to a paid key. |
| Keep `/api/weather` "just in case"                        | Unused public route that spends a shared quota outside quotaService; it would need its own limiter and budget.                           |

## What we give up

- **The runner's IPs are shared too** (GitHub-hosted runners, Azure ranges). They are far less
  exhausted than Render's, but Open-Meteo can still refuse a run. Alerts are best effort: a
  failed location or day is skipped, never retried the next day.
- **Two hops instead of one:** the job sends forecasts back to the server, so that request needs
  the same validation as any untrusted input (architecture §19.1).
- **GitHub may delay or skip scheduled runs**, and disables schedules after 60 days without
  commits (architecture §20).
- **Privacy:** rounded trip coordinates (2 decimals) go from the runner to Open-Meteo, with no user
  data. The privacy page already has to mention Open-Meteo for the browser forecast (0003).

## Revisit when

- **We pay for an Open-Meteo key or move off Render's shared IPs:** weather can go back to the
  server (cache, counting, one code path), as 0003 already says. The alert job then becomes one
  `POST /jobs/alerts` that does everything on the server.
- The log shows Open-Meteo refusing the runner most days: move to a paid key.
