# Sentinel: building a login and permissions system

**Live demo:** https://sentinel-ruby-nine.vercel.app/login · **Demo login:** admin@sentinel.demo 

## Why I built this

Most business software has the same problem hiding under it. Someone has to decide who gets in, what they're allowed to touch, and keep a record of what they did. When that goes wrong, you get leaked data or a failed audit. Companies in areas like aviation and banking care about it a lot.

I wanted a project that showed I could handle that side of software, not just build pages that look good. So I picked identity and access management and built a small version of it.

## What it does

People can register and sign in. Every new account starts as an employee with no special rights. An admin can open a users page, search for someone, change their role, disable their account, or unlock them if they've been locked out. There's an audit log of every sensitive action and a login history that includes the failed attempts. Users can change their own password or reset it by email if they forget it.

## How it fits together

The website is a React app. It talks to an Express API, and the API stores everything in PostgreSQL: users, roles, permissions, tokens and logs. When it's deployed, the website runs on Vercel, the API on Render and the database on Neon.

## Decisions I made, and why

**Two kinds of token.** The access token is a JWT that lasts 15 minutes. A second token, the refresh token, lives in an httpOnly cookie and is used to get a new access token. If someone steals an access token it stops working quickly. Refresh tokens are single-use, so each refresh gives you a new one. If an old one is ever used a second time, the server treats that as a sign it was stolen and logs the user out everywhere.

**The access token only lives in memory.** I didn't put it in localStorage, because any script running on the page can read that. The downside is you lose it on a page refresh, which is why the app asks for a fresh one on load.

**Permissions are looked up on every request.** The token says who you are, but not what you can do. The server checks your role in the database each time. That costs one extra query, but it means a demoted or disabled user loses access immediately instead of whenever their token expires. I thought that was worth it.

**Tokens are stored as hashes.** Refresh tokens and reset links are saved as SHA-256 hashes, the same idea as password hashing. If someone got a copy of the database they still couldn't use those tokens.

**The server enforces everything.** The page hides links you can't use, but that's just for looks. Every endpoint checks permissions itself, and the tests confirm an employee gets a 403 on admin routes.

**Reset requests don't give anything away.** The forgot-password form gives the same answer whether the email exists or not, so you can't use it to find out who has an account. Login does the same, with the same error and a similar response time for a wrong password and an unknown email.

**Guard rails for admins.** You can't disable or demote yourself, and the last active admin is protected, so nobody can lock the whole system by accident.

## Things that went wrong

These are the ones I remember. 

Getting PostgreSQL and Node talking to each other on Windows took longer than writing the login code. I hit a wrong-password error, then a "database does not exist" error, and in both cases the message was accurate and I'd just missed a step.

`localhost` isn't always the same as `127.0.0.1`. On my machine the browser couldn't open the dev site on `localhost`, and later the frontend couldn't reach the API through its proxy. It turned out Windows was resolving `localhost` to an IPv6 address that the server wasn't using. Pointing both at `127.0.0.1` fixed it. What helped was testing one layer at a time: first the API on its own, then the frontend.

Refresh tokens being single-use creates a trap. If two requests try to refresh at the same moment, the second one looks like a stolen token and the user gets signed out. I fixed it by making the app share one refresh request between everything that's waiting on it.

## Testing

There are unit tests for the password rules, token handling and input validation. There are also API tests that start the real app against a real PostgreSQL database and check things like: sign-up and login, lockout after repeated failures, role checks, role changes taking effect straight away, disabled users losing access, refresh token reuse, and the whole password reset flow. GitHub Actions runs all of it on every push.

