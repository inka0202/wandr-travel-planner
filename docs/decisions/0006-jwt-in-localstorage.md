# 0006. The JWT stays in localStorage, sent as a Bearer header

- **Status:** accepted
- **Date:** 2026-12-10
- **Context:** `docs/audit.md` §6 item 6 and §8 Group 4 ("httpOnly cookies: decision to keep
  localStorage for now"); requirements NFR-S9

## Why

The login token is a JWT kept in `localStorage` and sent as `Authorization: Bearer` by the single
axios instance (`client/src/api/axios.js`). Any script running on the page can read
`localStorage`, so a cross-site scripting (XSS) bug would let an attacker steal the token and act
as the user until it expires. The usual alternative is an httpOnly cookie, which scripts can't
read. This record explains why Wandr doesn't switch now.

The client (Vercel) and the API (Render) are on **different sites**. A login cookie set by the
API would be a cross-site cookie: it needs `SameSite=None; Secure`, browsers increasingly block
such cookies (Safari already does by default), and a cookie that is sent automatically needs
CSRF protection on every state-changing route. The Socket.IO handshake (architecture §18) also
reads the same token, which is simple with a Bearer token and awkward with a cross-site cookie.

## Decision

- **Keep the JWT in `localStorage`**, sent only in the `Authorization` header. No cookies, so no
  CSRF surface.
- **Nothing else sensitive goes into browser storage** (NFR-S9). One exception, with its own
  rules: offline copies of trips in IndexedDB (decision 0007).
- **Keep the XSS surface small**, which is what actually protects the token:
  - React escapes all rendered text; the client uses no `innerHTML`,
    `dangerouslySetInnerHTML` or `eval`.
  - The page loads no third-party scripts: fonts are self-hosted (`@fontsource`), Leaflet is
    bundled, map tiles are images, and Stripe Checkout is a redirect, not an embedded script.
  - Error messages never echo user input (NFR-S5), and the client shows texts from
    `lib/messages.js`, never the server's message.
- **Limit the damage of a stolen token:** tokens expire after 7 days (`JWT_EXPIRES_IN`), and the
  `tv` claim against `user.tokenVersion` lets a password change or reset revoke every session.
  On a 401 the client clears the token and logs out.

## Options considered

| Option                                                    | Why not (or why)                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Token in `localStorage`, Bearer header**                | **Chosen.** Works across Vercel and Render with no cookie or CSRF handling, and the same token serves Socket.IO.                                  |
| httpOnly cookie set by the API (cross-site)               | Scripts can't read it, but it needs `SameSite=None`, is blocked by browsers that limit third-party cookies, and needs CSRF protection everywhere. |
| One site for client and API (custom domain)               | Makes a `SameSite=Lax` httpOnly cookie possible. Needs a paid domain and DNS for both services.                                                   |
| Proxy `/api` through Vercel rewrites                      | Same-site cookies without a domain, but WebSockets (Socket.IO) can't go through Vercel rewrites, and every request takes an extra hop.            |
| Short-lived token in memory + refresh token in a cookie   | Less exposure per token, but the refresh cookie has the same cross-site problem, and it adds a refresh flow on both sides.                        |

## What we give up

- **An XSS bug would expose the token** for up to 7 days, or until the user changes their password.
  With an httpOnly cookie the attacker could still act through the page while it is open, but
  couldn't take the token away.
- **There is no Content-Security-Policy on the client page.** `helmet` sets one only on API
  responses; Vercel serves the app without one. A CSP (`script-src 'self'`) would block most
  injected scripts, and is the cheapest next hardening. It must allow `connect-src` for the API,
  `https://api.open-meteo.com` (decision 0003) and the map tiles.
- **Logout is client-side.** It clears the token in this browser; a copied token stays valid until
  it expires or `tokenVersion` changes. "Log out everywhere" would mean incrementing
  `tokenVersion`.

## Revisit when

- **Before a public launch or taking real payments** (requirements "Before launch").
- Wandr gets **one domain for the client and the API**: then an httpOnly `SameSite=Lax` cookie is
  straightforward.
- **Any XSS finding**, or anything sensitive needs to be stored in the browser.
- A CSP is added to Vercel: record it here as an extra safeguard.
