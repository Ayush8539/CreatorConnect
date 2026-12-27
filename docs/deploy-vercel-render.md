# Deploy CreatorConnect — GitHub + Render + Vercel

## Step 1: Push to GitHub

1. Create a new **empty** repository on GitHub (e.g., `creatorconnect` — do **not** add README or `.gitignore`).
2. Run in `d:\CarrerConnect`:

```powershell
git add .
git status   # double-check .env is NOT listed!
git commit -m "Initial CreatorConnect production-ready release"
git branch -M main
git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
git push -u origin main
```

---

## Step 2: Deploy Backend + PostgreSQL on Render

1. Go to [render.com](https://render.com) → **New +** → **Blueprint**.
2. Connect your GitHub repo — Render automatically detects `render.yaml` and creates:
   - **`creatorconnect-db`** (PostgreSQL 16, free tier)
   - **`creatorconnect-api`** (FastAPI Docker service, runs `alembic upgrade head` on startup, health check `/api/v1/health/ready`)
3. Wait for the first deploy to turn **Live**, then copy your Render URL (e.g., `https://creatorconnect-api.onrender.com`).
4. Verify in browser:
   - `https://<YOUR-RENDER-URL>/api/v1/health/ready` → `{"status":"ok","database":"ok"}`

> **Note:** Free Render services sleep after inactivity (~30–60s cold start on first hit). Also `render.yaml` uses `EMAIL_PROVIDER=console` initially; switch to `resend` / `sendgrid` / `smtp` + `EMAIL_API_KEY` when you want live emails delivered.

---

## Step 3: Deploy Frontend on Vercel

1. In `frontend/vercel.json`, replace `https://YOUR-RENDER-BACKEND.onrender.com` with your real Render URL, then commit & push:
   ```powershell
   git add frontend/vercel.json
   git commit -m "Point Vercel API proxy to Render backend"
   git push
   ```
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repo.
3. Set **Root Directory** to **`frontend`**.
4. Framework preset: **Vite** (Build Command: `npm run build`, Output Directory: `dist`).
5. Click **Deploy** and copy your Vercel URL (e.g., `https://creatorconnect.vercel.app`).

---

## Step 4: Link Vercel Domain Back in Render

1. Open `creatorconnect-api` on Render → **Environment**.
2. Update both variables to your **exact** Vercel URL (no trailing slash):
   - `ALLOWED_ORIGINS` = `https://<YOUR-VERCEL-APP>.vercel.app`
   - `FRONTEND_PUBLIC_URL` = `https://<YOUR-VERCEL-APP>.vercel.app`
3. Save changes (Render redeploys automatically).

---

## Step 5: Smoke Test

- Open `https://<YOUR-VERCEL-APP>.vercel.app`
- Sign up / sign in (cookies work same-origin via Vercel `/api/*` rewrite)
- Refresh `/dashboard` and `/projects` (SPA rewrite prevents 404)
- Optional: Run `python -m app.scripts.seed` once in Render Shell if you want starter demo projects in production DB.
