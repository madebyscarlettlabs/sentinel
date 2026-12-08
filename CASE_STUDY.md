# Sentinel: Identity & Access Management

> **Draft.** Edit this in your own words before publishing on Scarlet Labs. Replace everything in [square brackets], and delete anything that isn't true for your build. Recruiters can tell when a case study isn't the author's own, so make the "Challenges" section genuinely yours.

**Live demo:** [your Vercel link] · **Code:** [your GitHub link]
**Demo login (view only):** [demo email] / [demo password]
**Stack:** React, Node.js, Express, PostgreSQL, JWT, bcrypt, Zod · Tested with Node's test runner and GitHub Actions · Deployed on Vercel, Render and Neon

[Screenshot: login page]  [Screenshot: users page]  [Screenshot: audit log]

## The problem

Every company that runs internal software has to answer two questions reliably: *who is this person?* and *what are they allowed to do?* Getting it wrong means data leaks, and in regulated industries such as aviation, banking and healthcare, it also means failed audits. I built Sentinel to show that I can design and ship this kind of security-critical system, not only screens that look good.

## What it does

- Registration, sign-in and sign-out with strong password rules
- Role-based access control: admin, manager and employee, each with specific permissions
- An admin console to search users, change roles, disable accounts and unlock locked ones
- An audit log of every sensitive action, and a login history including failed attempts
- Password change and a forgot-password flow with one-time email links
- Brute-force protection and session management

## Architecture

```
Browser (React) ──► Vercel ──rewrite /api──► Express API (Render) ──► PostgreSQL (Neon)
   │                                              │
   └─ access token kept in memory                 └─ roles, permissions, tokens, logs
   └─ refresh token in an httpOnly cookie
```

The API is a stateless Express app. All state lives in PostgreSQL: users, roles, permissions, hashed refresh tokens, password-reset tokens, login history and audit logs.

## Key decisions

**Short-lived access token, rotating refresh token.** A 15-minute JWT authorises requests. A separate random refresh token, stored in an `httpOnly` cookie, gets a new access token. Every refresh replaces the refresh token. If an old one is ever replayed, the server treats it as theft and signs the user out everywhere.

**Access token in memory, not localStorage.** Any script on the page can read localStorage, so a single cross-site scripting bug would expose the token. Memory plus an httpOnly cookie limits that.

**Permissions come from the database on every request.** The token only says who you are. Your current role and permissions are looked up each time, so promoting, demoting or disabling someone takes effect immediately instead of waiting for a token to expire. The cost is one extra query per request, which I accepted for correctness.

**Tokens are stored hashed.** Refresh and reset tokens are saved as SHA-256 hashes, so a database leak can't be replayed as working sessions or reset links.

**Server enforces everything.** The interface hides links you can't use, but that's cosmetic. Every endpoint checks permissions itself, and tests prove an employee gets a 403.

**Safe by default.** Registration always creates an `employee`. A user can't pick a role, and tests cover an attempt to sneak in `role: admin`.

## Threats considered

| Threat | What I did |
|--------|-----------|
| Password guessing | bcrypt (cost 12), rate limiting, account lockout after 5 failures |
| Finding which emails have accounts | Same error and similar timing for wrong password and unknown email; the reset form answers identically either way |
| Stolen database | Passwords, refresh tokens and reset tokens are all hashed |
| Stolen refresh token | Rotation with reuse detection |
| Leaked reset link | Single use, 30-minute expiry, only the newest link works, removed from the address bar and sent with no referrer |
| Admin locking themselves out | Can't disable or demote yourself; the last active admin is protected |
| Insider misuse | Everything sensitive is written to an audit log with who, what, when and from where |
| Bad input | Every request is validated with Zod; request size is capped; error messages never leak internals |

## Database design

[Add a diagram or table list: users, roles, permissions, role_permissions, refresh_tokens, password_resets, login_history, audit_logs. Explain why roles and permissions are separate tables: you can add a new role or change what a role can do without touching code.]

## Testing

- Unit tests for password rules, token handling and input validation
- [N] end-to-end tests that run against a real PostgreSQL database and cover: sign-up and sign-in, lockout, role enforcement, immediate effect of role changes, disabling users, refresh-token rotation and reuse detection, password change, and the full reset flow
- GitHub Actions runs everything on each push [add a badge once the first run passes]

## Challenges and what I learned

[Rewrite these from your own experience. Real examples from this build you can draw on:]

- **A rotation race condition.** Because refresh tokens are single-use, two browser requests refreshing at the same moment would look like token theft. I fixed it by sharing one in-flight refresh request across the app.
- **`localhost` is not always `127.0.0.1`.** On my Windows machine the frontend couldn't reach the API because `localhost` resolved to an IPv6 address the server wasn't using. I found it by testing each layer separately.
- **Cookies across domains.** Browsers increasingly block third-party cookies, so hosting the website and API on different domains could break sign-in. I routed API calls through the website's own domain with a rewrite so the cookie stays first-party.
- **Rate limiting behind proxies.** Behind two proxies, every visitor looked like the same IP until I configured how many proxies to trust.

## What I'd build next

Two-factor authentication, email verification at sign-up, a page for users to see and end their own active sessions, an editor for roles and permissions, and organisation-level separation for multi-tenant use.

## Tech summary

React 18 · Vite · React Router · Node.js · Express · PostgreSQL · JWT · bcrypt · Zod · Helmet · express-rate-limit · GitHub Actions · Vercel · Render · Neon
