# Sentinel: Identity & Access Management

A secure platform for managing users, roles and access. Part of the Scarlet Labs portfolio.

**Live demo:** [add your Vercel link] · **Demo login (view only):** [demo email] / [demo password]

[![CI](https://github.com/YOUR-USERNAME/sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR-USERNAME/sentinel/actions)

## Features
- Registration, sign-in, sign-out, strong password policy
- Role-based access control (admin, manager, employee) enforced on the server
- Admin console: search users, change roles, disable/enable accounts, unlock locked accounts
- Audit log of sensitive actions and login history including failed attempts
- Change password, and a forgot-password flow with one-time, expiring email links
- Brute-force protection: rate limiting plus account lockout
- Refresh-token rotation with reuse (theft) detection
- Dark red sci-fi interface that works on desktop and mobile

## Stack
React (Vite) · Node.js (Express) · PostgreSQL · JWT · bcrypt · Zod · Helmet

## Run it locally

You need Node.js 18+ and PostgreSQL installed. Create an empty database called `sentinel` (for example with pgAdmin).

### Backend
```bash
cd backend
cp .env.example .env        # Windows: copy .env.example .env
# edit .env: set DATABASE_URL (your Postgres password) and a long random JWT_ACCESS_SECRET
npm install
npm run db:init             # creates tables, seeds roles, creates the first admin
npm run dev                 # API on http://localhost:4000
```

Generate a secret with:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Frontend (new terminal)
```bash
cd frontend
npm install
npm run dev                 # app on http://localhost:5173
```

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your `.env`, or register (new accounts are always `employee`).

**Forgot password in development:** with `EMAIL_PROVIDER=console` (the default) the reset link is printed in the backend terminal instead of being emailed.

If you re-run `npm run db:init` after updating the project, it is safe: it only adds what's missing.

## Tests

```bash
cd backend
npm test
```

- **Unit tests** run with no setup.
- **API integration tests** run against a real PostgreSQL database. Create a second, **empty** database named something like `sentinel_test` and add this line to `backend/.env`:
  ```
  TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/sentinel_test
  ```
  The tests wipe that database, so they refuse to run unless its name contains "test". Without the variable they are skipped.

GitHub Actions runs both on every push (see `.github/workflows/ci.yml`).

## Deploy
See [DEPLOY.md](DEPLOY.md) for a step-by-step guide (GitHub, Neon, Render, Vercel).

## How authentication works

1. **Login** checks the password (bcrypt) and returns a short-lived **access token** (JWT, 15 min). It also sets a long-lived **refresh token** as an `httpOnly` cookie.
2. The frontend keeps the access token **in memory only**, never in localStorage.
3. When the access token expires, or the page reloads, the frontend calls `/api/auth/refresh`. The refresh token is **rotated** on every use.
4. If an already-used refresh token is presented again, all of that user's sessions are revoked (theft detection).
5. Refresh and reset tokens are stored **hashed (SHA-256)**.

## Security measures
- bcrypt hashing (cost 12) and a strong password policy
- Rate limiting on sign-in, registration, password change and reset requests, plus per-account lockout after 5 failed attempts
- Identical responses for unknown email and wrong password (with equalised timing), and for reset requests
- Permissions loaded from the database on every request, so role changes and disabled accounts apply immediately
- Reset links: single use, 30-minute expiry, only the newest works, hashed in the database
- Zod validation, Helmet headers, request size limit, CORS limited to one origin
- Every sign-in attempt and sensitive action recorded in `login_history` and `audit_logs`

## Access control
Permissions are checked on the server for every request (`requirePermission`). The UI hides links you can't use, but that is only a convenience.

| Role | Permissions |
|------|-------------|
| admin | users:read, users:write, roles:assign, audit:read |
| manager | users:read, audit:read |
| employee | none (own profile and own sign-in history) |

Safeguards: you can't disable or demote yourself, the last active admin can't be removed, disabling a user revokes all their sessions, and changing or resetting a password signs the user out everywhere.

## API
| Method | Path | Needs |
|--------|------|-------|
| POST | /api/auth/register, /login, /refresh, /logout | - |
| POST | /api/auth/forgot-password, /reset-password | - |
| POST | /api/auth/change-password | signed in |
| GET | /api/auth/me | signed in |
| GET | /api/users, /api/users/roles | users:read |
| PATCH | /api/users/:id/status, POST /api/users/:id/unlock | users:write |
| PATCH | /api/users/:id/role | roles:assign |
| GET | /api/logs/audit, /api/logs/logins | audit:read |
| GET | /api/logs/my-logins | signed in |

## Database
`users`, `roles`, `permissions`, `role_permissions`, `refresh_tokens`, `password_resets`, `login_history`, `audit_logs`. See `backend/db/schema.sql`.

## Case study
See [CASE_STUDY.md](CASE_STUDY.md) for architecture, decisions and lessons learned.

## Roadmap
- [x] Registration, login, refresh-token rotation, lockout
- [x] Admin console, audit log, login history
- [x] Change password and forgot-password
- [x] API integration tests and CI
- [x] Deployment guide and case study draft
- [ ] Two-factor authentication
- [ ] Email verification at sign-up
- [ ] Page for viewing and ending your own active sessions
