# Wandr — Intelligent Travel Planner

🌍 **Live:** https://wandr-travel-planner-red.vercel.app

Plan your next trip: search any destination, see live weather forecasts and
nearby attractions on an interactive map, and save your favourite trips to
revisit anytime.

---

## Screenshots

![Search results page showing weather, attractions, and map](./docs/demo-week3/03-results-weather.png)

---

## Tech Stack

| Layer            | Technology                                        |
| ---------------- | ------------------------------------------------- |
| Frontend         | React 18, Vite 5, Tailwind CSS 3, installable PWA |
| Routing          | React Router 7                                    |
| Backend          | Node.js 22, Express 4, Socket.IO 4                |
| Database         | MongoDB Atlas (Mongoose 8)                        |
| Auth             | JWT (jsonwebtoken) + bcryptjs                     |
| Maps             | Leaflet.js + react-leaflet 4                      |
| Weather          | Open-Meteo (geocoding and forecast, free, no key) |
| Attractions      | OpenTripMap API (free tier)                       |
| AI assistant     | Google Gemini (free tier)                         |
| Payments         | Stripe (test mode)                                |
| Email            | Brevo                                             |
| Push             | Web Push (VAPID)                                  |
| Frontend hosting | Vercel                                            |
| Backend hosting  | Render                                            |

---

## Features

- **Search** — weather, a 7-day forecast and nearby attractions for any destination, on a map
- **Accounts** — email verification, password reset, account settings and deletion
- **Trips** — save, edit and reorder attractions, keep notes; a draft survives login
- **Sharing** — invite editors and viewers, public read-only links, group chat
- **AI assistant** — suggests real attractions inside a trip
- **Ratings** — stars and reviews for attractions
- **Wandr Plus** — folders, destination comparison, forecast alerts, higher limits
- **Installable app** — offline copies of opened trips, update prompt, push notifications
- **Partners** — tourism offices see anonymous planning-trend reports for any city (PDF, CSV)

---

## Local Development

### Prerequisites

- Node.js 22+
- MongoDB Atlas account (free) — or a local MongoDB instance
- OpenTripMap API key (free at https://dev.opentripmap.org/product)

### Setup

```bash
# Clone the repo
git clone https://github.com/inka0202/wandr-travel-planner.git
cd wandr-travel-planner

# Install and start the backend
cd server
cp .env.example .env          # fill in your values
npm install
npm run dev                   # runs on http://localhost:5000

# In a second terminal, install and start the frontend
cd ../client
cp .env.example .env          # VITE_API_BASE_URL can stay blank for dev
npm install
npm run dev                   # runs on http://localhost:5173
```

The Vite dev server proxies all `/api/*` requests to `http://localhost:5000` automatically — no
CORS config needed in development.

### Environment variables

The server refuses to start without the four **required** ones. The others are optional: without
them only that feature is off.

**`server/.env`** (see `server/.env.example` for comments)

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | At least 32 characters (`node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`) |
| `SEARCH_IP_HASH_KEY` | yes | At least 32 characters, different from `JWT_SECRET` |
| `CLIENT_ORIGIN` | yes | Allowed frontend origins, comma-separated, exact match, never `*` |
| `NODE_ENV`, `PORT`, `JWT_EXPIRES_IN` | no | `production` on Render; port 5000; token lifetime (`7d`) |
| `OPENTRIPMAP_API_KEY` | no | Attractions; without it only `/api/attractions` fails |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | AI assistant |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | no | Emails; `EMAIL_FROM` must be a sender verified in Brevo |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PLUS_MONTHLY`, `STRIPE_PRICE_PLUS_YEARLY` | no | Wandr Plus, **test mode only** (a live key stops the server) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | no | Push notifications (`npx web-push generate-vapid-keys`); need an `https://` origin |
| `JOBS_TOKEN` | no | At least 32 characters; protects the forecast-alert job routes |

**`client/.env`**

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Blank in development (the Vite proxy handles `/api`). In production the Render origin **including `/api`**, e.g. `https://<render-host>/api`. Baked in at build time: changing it needs a Vercel redeploy. |

---

## Project Structure

```
wandr/
├── client/          # React + Vite frontend (deployed to Vercel)
└── server/          # Express + Mongoose backend (deployed to Render)
```

Each package has its own `package.json` and `node_modules`. No workspace hoisting.

---

## Deployment

**Backend: Render Web Service**

- Root Directory: `server`; Build Command: `npm ci`; Start Command: `npm start`
- Health Check Path: `/health`
- Environment: `NODE_ENV=production` and the server variables above, with production values
  (separate keys from development)
- Stripe webhook endpoint (test mode): `https://<render-host>/api/billing/webhook`; its signing
  secret goes in `STRIPE_WEBHOOK_SECRET`

**Frontend: Vercel**

- Root Directory: `client`; Framework: Vite; Build Command: `npm run build`; Output: `dist`
- Environment: `VITE_API_BASE_URL` = the Render origin including `/api`
- `client/vercel.json` handles the SPA rewrite and the headers for `/shared/*` and the service
  worker

**Database: MongoDB Atlas M0 (free tier)**

- Network access must allow Render (and your own IP when you run scripts)
- Production runs with `autoIndex` off: after a deploy that adds indexes, run `npm run indexes`
  (dry run), then `npm run indexes -- --apply`, from `server/` with the production URI

**GitHub Actions**

- `ci.yml` runs lint, format check, tests and the client build on every push and pull request
- `alerts.yml` runs the forecast-alert job daily: repository variable `API_BASE_URL` (the Render
  origin including `/api`) and secret `JOBS_TOKEN` (the same value as on Render)

**Keepalive:** UptimeRobot pings `/health` every 5 minutes so Render doesn't sleep.
