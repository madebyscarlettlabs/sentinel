# Sentinel: Identity & Access Management

Why I built it

Any company with internal software needs to know two things: who you are, and what you're allowed to do. Get that wrong and data leaks, or in fields like banking, healthcare and aviation, you fail an audit. I wanted to show I can build the security side of an app, not just nice screens.

What it does
Sign up, sign in and sign out, with strong password rules
Three roles (admin, manager, employee), each with its own permissions
An admin console to search users, change roles, and disable or unlock accounts
An audit log of sensitive actions, plus login history including failed attempts
Password changes and "forgot password" with one-time email links
Protection against password guessing
How it fits together
React (Vercel) ──/api──► Express API (Render) ──► PostgreSQL (Neon)
Decisions I made

Two tokens. A 15-minute access token handles requests, and a refresh token gets a new one. Each refresh token works once. If an old one shows up again, I assume it was stolen and sign the user out everywhere.

Nothing sensitive in localStorage. The access token stays in memory and the refresh token in an httpOnly cookie, so page scripts have a harder time stealing them.

Permissions are checked fresh on every request. If someone is demoted or disabled, it applies immediately. It costs an extra database query, and I think that's worth it.

The server has the final say. Hiding a button isn't security, so the API checks permissions itself. New sign-ups are always employees, even if they try to send role: admin.

Security
Risk	What I did
Password guessing	bcrypt (cost 12), rate limiting, lockout after 5 failures
Finding out who has an account	Same response whether or not the email exists
Stolen database	Passwords and tokens are stored hashed
Leaked reset link	Works once, expires in 30 minutes, only the newest is valid
Admins locking everyone out	You can't disable or demote yourself, and the last admin is protected
Bad input	Everything is validated with Zod
Database

Tables: users, roles, permissions, role_permissions, refresh_tokens, password_resets, login_history, audit_logs. Roles and permissions are separate, so I can change what a role does without changing code.

Testing

Unit tests cover passwords, tokens and validation. [N] end-to-end tests run against a real PostgreSQL database, and GitHub Actions runs them on every push.

What went wrong along the way
Refreshing twice at once looked like token theft, so the app now shares a single refresh request.
localhost wasn't 127.0.0.1. On Windows it resolved to an IPv6 address my API wasn't using.
Cross-domain cookies could break sign-in, so I route API calls through the website's own domain.
Rate limiting saw every visitor as one IP until I set how many proxies to trust.
What's next

Two-factor authentication, email verification, a page to manage your active sessions, and a role editor.

Built with: React, Vite, Node.js, Express, PostgreSQL, JWT, bcrypt, Zod, Helmet
