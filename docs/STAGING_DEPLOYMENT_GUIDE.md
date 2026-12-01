# ExpertHub Cloud Staging Deployment Guide

## Architecture
- **Frontend**: Vercel (`frontend/`, SPA config in `frontend/vercel.json`)
- **Backend (Express + Socket.io)**: Render Web Service (`backend/`, Blueprint in `render.yaml`, or Docker via `backend/Dockerfile`)
- **Database**: MongoDB Atlas (dedicated `experthub_staging` database, TLS enabled, dedicated least-privilege DB user)
- **Payments**: Stripe **TEST** mode (`sk_test_...` / `pk_test_...`)

## Step-by-Step Setup
1. **MongoDB Atlas (Staging)**:
   - Create a dedicated staging database user (`experthub_staging_app`) with `readWrite` on `experthub_staging` only.
   - Copy the `mongodb+srv://...` connection string.
2. **Backend on Render**:
   - Create a New Web Service (or Blueprint using `render.yaml`) pointing to `MayankGitHub86/Experthub` (`rootDir: backend`).
   - Set all `sync: false` environment variables from `backend/.env.staging.example`.
   - Copy the Render service URL (e.g. `https://experthub-staging-api.onrender.com`) and its **Deploy Hook URL**.
3. **Frontend on Vercel**:
   - Import `MayankGitHub86/Experthub` with Root Directory = `frontend` (`frontend/vercel.json` is auto-detected).
   - Set `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, and `VITE_STRIPE_PUBLISHABLE_KEY` (from `frontend/.env.staging.example`).
   - Copy the Vercel staging URL (e.g. `https://experthub-staging.vercel.app`).
4. **Google Cloud Console (Staging OAuth)**:
   - Add Authorized JavaScript origin: `https://<your-vercel-staging-domain>`
   - Add Authorized redirect URI: `https://<your-render-staging-domain>/api/v1/auth/google/callback`
5. **Stripe Dashboard (Test Mode)**:
   - Complete platform onboarding if `card_payments` / `transfers` are inactive.
   - Add webhook endpoint `https://<your-render-staging-domain>/webhooks/stripe/events` and copy `whsec_...` to `STRIPE_WEBHOOK_SECRET`.
6. **GitHub Environment (`staging`)**:
   - Variables: `STAGING_API_URL`, `STAGING_FRONTEND_URL`
   - Secrets: `STAGING_DEPLOY_WEBHOOK` (Render deploy hook), `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
