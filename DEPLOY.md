# Deploying Sentinel (free tier, step by step)

You will set up four free services, **in this order**, because each one needs the address of the one before it:

| Order | Service | What it hosts |
|-------|---------|---------------|
| 1 | GitHub | Your code |
| 2 | Neon | The PostgreSQL database |
| 3 | Render | The backend API |
| 4 | Vercel | The website (frontend) |

Free-tier limits change, so check each site's current pricing page. At the time of writing, Render's free web services go to sleep when idle (the first visit after a pause takes up to a minute to wake up).

Keep a text file open and paste each address into it as you go.

---

## 1. Put the code on GitHub

1. Install Git from git-scm.com if `git --version` doesn't work in PowerShell.
2. Create a free account at github.com, click **New repository**, name it `sentinel`, leave it **empty** (no README), and click **Create**.
3. In PowerShell, from the project folder (the one containing `backend` and `frontend`):

```
git init
git add .
git status
```

Check the list. **`.env` must NOT appear** (it holds your passwords), and neither should `node_modules`. `.env.example` is fine. Then:

```
git commit -m "Sentinel identity and access management"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/sentinel.git
git push -u origin main
```

If Git asks who you are, run `git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`, then commit again.

After the push, open the **Actions** tab on GitHub. The tests run automatically, and a green tick means they passed.

## 2. Create the database on Neon

1. Sign up at neon.tech and create a project (any name, closest region).
2. Copy the **connection string**. It looks like `postgresql://user:password@ep-xxxx.neon.tech/neondb?sslmode=require`. Save it as `NEON_URL` in your text file.

## 3. Create the tables and the first admin on Neon

Run this from your computer. Replace the values in capitals:

```
cd backend
$env:DATABASE_URL="NEON_URL"
$env:ADMIN_EMAIL="admin@your-demo-domain.example"
$env:ADMIN_PASSWORD="a-long-strong-unique-password"
$env:DEMO_MANAGER_EMAIL="demo@sentinel.demo"
$env:DEMO_MANAGER_PASSWORD="Demo!Viewer2026"
npm run db:init
```

You should see "Schema applied", "Admin account created" and "Demo manager account created". Then close that PowerShell window so the passwords disappear from memory.

Notes:
- Use a **made-up admin email**, not your real one. The demo account can see the user list.
- The **demo manager** is for recruiters: it can view users, the audit log and login history, but cannot change anything. Put its login in your README. Keep the admin login private.
- The script refuses to use the default admin password on a remote database. That is intentional.

## 4. Deploy the backend on Render

1. Sign up at render.com, click **New**, then **Web Service**, and connect your GitHub repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
3. Add **Environment Variables**:

| Name | Value |
|------|-------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | your `NEON_URL` |
| `JWT_ACCESS_SECRET` | a long random value (see below) |
| `TRUST_PROXY` | `2` |
| `EMAIL_PROVIDER` | `console` (see "Email" below) |
| `CLIENT_ORIGIN` | `https://temporary.example` (you'll fix this in step 6) |
| `APP_URL` | `https://temporary.example` (you'll fix this in step 6) |

Generate the secret on your computer:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

4. Click **Create Web Service** and wait for "Live". Copy its address (like `https://sentinel-api-xxxx.onrender.com`).
5. Visit `https://YOUR-RENDER-ADDRESS/api/health`. You should see `{"status":"ok"}`.

## 5. Deploy the frontend on Vercel

1. Open `frontend/vercel.json` and replace `YOUR-BACKEND-NAME.onrender.com` with your real Render address (no `https://`, no trailing slash). Save, then:

```
git add .
git commit -m "Point frontend at the deployed API"
git push
```

2. Sign up at vercel.com, click **Add New**, then **Project**, and import your repo.
3. Set **Root Directory** to `frontend`. Vercel detects Vite automatically. Click **Deploy**.
4. Copy the address it gives you (like `https://sentinel-xxxx.vercel.app`).

Why this works: the `vercel.json` rewrite makes the browser talk only to your Vercel address. Vercel quietly forwards `/api/...` to Render. That keeps the login cookie "first-party", so it isn't blocked by browsers that restrict third-party cookies.

## 6. Tell the backend where the website lives

Back on Render, open your service, then **Environment**, and change:

- `CLIENT_ORIGIN` to your Vercel address (no trailing slash)
- `APP_URL` to the same Vercel address

Save. Render redeploys automatically.

## 7. Test it

1. Open your Vercel address (the first load may take up to a minute while Render wakes up).
2. Sign in with the **admin** account. You should see Users, Audit log and Logins.
3. Refresh the page. You should stay signed in.
4. Register a new account, then change its role from the Users page.
5. Sign in with the **demo manager**. You should see the lists but no role dropdowns.
6. Try "Forgot your password?". In console mode the link appears in Render's **Logs** tab.

---

## Email for password resets

- `EMAIL_PROVIDER=console` prints the reset link in the backend logs instead of sending an email. Fine for a demo, but real users won't receive anything.
- `EMAIL_PROVIDER=resend` sends real email through resend.com. Add `RESEND_API_KEY`, and set `EMAIL_FROM`. Without a verified domain, Resend only delivers to the email you signed up with. Good enough to record a demo of the flow yourself.

## Troubleshooting

| Problem | Likely cause and fix |
|---------|----------------------|
| First visit takes a minute | Render's free service was asleep. Normal. |
| "Request failed" on the site | `vercel.json` still has the placeholder address, or Render is down. Test `/api/health` on Render directly. |
| Signed out on every refresh | The cookie isn't being kept. Check `NODE_ENV=production` is set on Render and the rewrite in `vercel.json` is correct. |
| Everyone shares one rate limit / "too many attempts" | `TRUST_PROXY` should be `2` on Render. |
| `db:init` says it refuses the default password | Set `ADMIN_PASSWORD` to something strong and unique. |
| Database SSL error | Make sure your Neon string ends with `?sslmode=require`. |
| Render build fails | Check the **Root Directory** is `backend`, and read the build log. |

**Fallback if cookies still fail:** set `VITE_API_URL` on Vercel to `https://YOUR-RENDER-ADDRESS/api`, set `CLIENT_ORIGIN` on Render to your Vercel address, and redeploy both. This makes the browser call Render directly (cross-site cookies), which works in most browsers but not in ones that block third-party cookies.

## Before you share the link
- Change nothing on the admin account's email or password in public screenshots.
- Make sure no real people's data is in the database.
- Run `npm audit` in both folders and note anything serious in the README.
