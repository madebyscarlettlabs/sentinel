# Sentinel

Sentinel is an identity and access management app. People can sign up and log in, admins can decide who is allowed to do what, and every important action gets written to a log so you can see who did it and when.

I built it as part of my portfolio at Scarlet Labs. I wanted one project that deals with the boring-but-critical part of business software: logins, permissions and audit trails.

**Live demo:** https://sentinel-ruby-nine.vercel.app/login
**Demo login:** admin@sentinel.demo

## What it does

- Sign up, sign in, sign out
- Three roles: admin, manager and employee, each with its own permissions
- An admin page to search users, change roles, disable accounts and unlock people who got locked out
- An audit log of sensitive actions, and a login history that includes failed attempts
- Change password, and a forgot-password flow with one-time email links
- Lockout after 5 wrong passwords, plus rate limiting on the sign-in endpoints

## Built with

React (Vite), Node.js with Express, PostgreSQL, JWT, bcrypt, Zod and Helmet.

## Running it on your own machine

You need Node.js 18 or newer and PostgreSQL. First create an empty database called `sentinel` (pgAdmin makes this easy).

Backend:

```bash
cd backend
cp .env.example .env
```

On Windows use `copy .env.example .env`. Open `.env` and fill in two things: `DATABASE_URL` with your Postgres password, and `JWT_ACCESS_SECRET` with a long random string. You can make one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then:

```bash
npm install
npm run db:init
npm run dev
```

`db:init` creates the tables and the first admin account (the email and password come from your `.env`). It's safe to run again later, it only adds what's missing.

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with the admin account. If `localhost` doesn't load on Windows, try http://127.0.0.1:5173.

**Forgot password while developing:** the app doesn't send real email locally. The reset link is printed in the backend terminal instead.

## Tests

```bash
cd backend
npm test
```

The unit tests run straight away. The API tests need their own empty database, because they wipe it between runs. Create one called something like `sentinel_test` and add this to `backend/.env`:

```
TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/sentinel_test
```

The tests refuse to run unless the database name contains "test", so they can't touch your real data. If the variable isn't set they're skipped. GitHub Actions runs everything on each push.

## How login works

1. You sign in with email and password. The password is checked against a bcrypt hash.
2. The server gives back a short-lived access token (15 minutes) and sets a refresh token as an httpOnly cookie.
3. The frontend keeps the access token in memory only, never in localStorage.
4. When the access token runs out, or you reload the page, the frontend quietly asks for a new one using the cookie. Each refresh token works once and is swapped for a new one.
5. If an old refresh token ever shows up again, the server assumes it was stolen and signs that user out everywhere.
6. Refresh and reset tokens are stored as hashes, so a database leak doesn't hand anyone a working session.

## Roles

The server checks permissions on every request. The interface hides links you can't use, but that is only for convenience.

| Role | Can do |
|------|--------|
| admin | view users, edit users, assign roles, read the audit log |
| manager | view users, read the audit log |
| employee | see their own profile and their own sign-ins |

Some guard rails: you can't disable or demote yourself, the last active admin can't be removed, and disabling someone ends all their sessions straight away. Changing or resetting a password signs that user out on every device.

## API

| Method | Path | Who |
|--------|------|-----|
| POST | /api/auth/register, /login, /refresh, /logout | anyone |
| POST | /api/auth/forgot-password, /reset-password | anyone |
| POST | /api/auth/change-password | signed in |
| GET | /api/auth/me | signed in |
| GET | /api/users, /api/users/roles | users:read |
| PATCH | /api/users/:id/status | users:write |
| POST | /api/users/:id/unlock | users:write |
| PATCH | /api/users/:id/role | roles:assign |
| GET | /api/logs/audit, /api/logs/logins | audit:read |
| GET | /api/logs/my-logins | signed in |

## Database

Eight tables: `users`, `roles`, `permissions`, `role_permissions`, `refresh_tokens`, `password_resets`, `login_history` and `audit_logs`. The schema is in `backend/db/schema.sql`.

