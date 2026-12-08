# Sentinel: Identity & Access Management

## Why I built it

Any company with internal software needs to know two things: who you are, and what you're allowed to do. Get that wrong and data leaks, or in fields like banking, healthcare and aviation, you fail an audit. I wanted to show I can build the security side of an app, not just nice screens.

## Features

- 🔐 Sign up, sign in and sign out, with strong password rules
- 👥 Admin, manager and employee roles, each with its own permissions
- 🧰 Admin console to search users, change roles, and disable or unlock accounts
- 📋 Audit log and login history, including failed attempts
- ✉️ Password changes and one-time "forgot password" links
- 🚫 Protection against password guessing

## Architecture

```mermaid
flowchart LR
    A[React on Vercel] -->|/api| B[Express API on Render]
    B --> C[(PostgreSQL on Neon)]
```

## Decisions I made

- **Two tokens.** A 15-minute access token, plus a single-use refresh token. If an old refresh token shows up again, the user is signed out everywhere.
- **No tokens in `localStorage`.** The access token stays in memory and the refresh token in an `httpOnly` cookie.
- **Fresh permission checks.** Demoting or disabling someone applies immediately, at the cost of an extra query.
- **The server has the final say.** New sign-ups are always employees, even if they send `role: admin`.

## Security

| Risk | What I did |
|---|---|
| Password guessing | bcrypt (cost 12), rate limiting, lockout after 5 failures |
| Finding out who has an account | Same response whether or not the email exists |
| Stolen database | Passwords and tokens are stored hashed |
| Leaked reset link | Works once, expires in 30 minutes, only the newest is valid |
| Admins locking everyone out | No self-disable or self-demote, and the last admin is protected |
| Bad input | Everything is validated with Zod |

## Database

`users` · `roles` · `permissions` · `role_permissions` · `refresh_tokens` · `password_resets` · `login_history` · `audit_logs`

Roles and permissions are separate, so I can change what a role does without changing code.

## Testing

Unit tests cover passwords, tokens and validation. **[N]** end-to-end tests run against a real PostgreSQL database, and GitHub Actions runs them on every push.


