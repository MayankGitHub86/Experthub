# ExpertHub Staging Deployment — External Configuration Checklist

## ✅ INSTRUCTIONS FOR MANUAL SETUP

This checklist provides exact locations where you must enter credentials. **Do not paste secrets into chat.**

---

## 1. MongoDB Atlas Staging Database

### Setup Steps:
1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/)
2. Create a **new project** named `ExpertHub Staging`
3. Create a **new cluster** (Starter M0 free tier is fine)
   - Region: Choose closest to your users
   - Provider: AWS/Azure/GCP (your choice)
4. Enable **TLS** (enabled by default)
5. Create a **dedicated database user**:
   - Username: `experthub_staging_app`
   - Password: Generate strong password
   - Permissions: Read/Write access to `experthub_staging` database only
6. Copy the connection string (looks like `mongodb+srv://...`)

### Where to Find It After Setup:
- **Dashboard** → Your Project → **Database** → **Cluster** → **Connect**
- Select **Driver: Node.js**
- Copy the `mongodb+srv://...` URI
- Replace `<username>` and `<password>` with the values you created

### Next Steps:
- ✅ You now have: `MONGODB_URI` for staging
- Record this value safely (not in chat)

---

## 2. Render Backend Staging Deployment

### Prerequisites:
- GitHub account with access to `MayankGitHub86/Experthub`
- Render account (free tier available at [render.com](https://render.com/))

### Setup Steps:

#### Option A: Using render.yaml (Recommended)
1. Log in to [Render Dashboard](https://dashboard.render.com/)
2. Click **+ New** → **Service**
3. Select **Connect a Repository**
4. Connect your GitHub account and select `MayankGitHub86/Experthub`
5. If prompted to create a Blueprint, select **Use existing render.yaml**
6. Configuration appears automatically:
   - **Name:** `experthub-backend-staging`
   - **Region:** Choose your region
   - **Plan:** Starter (free tier)
7. Under **Environment**, set these variables:
   - `MONGODB_URI` ← Paste the MongoDB Atlas URI from Step 1
   - `BASE_URL` ← Will be `https://experthub-backend-staging.onrender.com` (assigned by Render)
   - `FRONTEND_URL` ← Will be `https://experthub-staging.vercel.app` (assigned by Vercel later)
   - `CORS_ORIGIN` ← Will be `https://experthub-staging.vercel.app`
   - `JWT_SECRET` ← Generate: `openssl rand -hex 32` or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `JWT_REFRESH_SECRET` ← Generate different one: `openssl rand -hex 32`
   - `GOOGLE_CLIENT_ID` ← From Google Console (Step 5)
   - `GOOGLE_CLIENT_SECRET` ← From Google Console (Step 5)
   - `GOOGLE_REDIRECT_URI` ← `https://experthub-backend-staging.onrender.com/api/v1/auth/google/callback`
   - `STRIPE_SECRET_KEY` ← From Stripe TEST keys (Step 6)
   - `STRIPE_WEBHOOK_SECRET` ← From Stripe webhooks (Step 6)
   - `SENDGRID_API_KEY` ← From SendGrid (Step 7)

8. Click **Deploy Service**
9. Wait for deployment (5-10 minutes)
10. Once deployed, copy the service URL

### Where to Find Values After Setup:
- **Render Dashboard** → Your Service → **Settings** → **Environment**
- **Render Dashboard** → Your Service → **Logs** to verify deployment
- Deployed URL shown at top of service page

### Next Steps:
- ✅ Record: `STAGING_API_URL` = `https://experthub-backend-staging.onrender.com`
- ✅ You need a **Deploy Hook** for GitHub Actions:
  - **Settings** → **Deploy Hook** → Copy the URL
  - Save this as `STAGING_DEPLOY_WEBHOOK` secret in GitHub

---

## 3. Vercel Frontend Staging Deployment

### Prerequisites:
- Vercel account (free tier at [vercel.com](https://vercel.com/))
- GitHub connected to Vercel

### Setup Steps:
1. Log in to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click **+ Add New...** → **Project**
3. Select **Import Git Repository**
4. Find and select `MayankGitHub86/Experthub`
5. Configure project:
   - **Framework Preset:** Vite
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
6. Under **Environment Variables**, set:
   - `VITE_API_BASE_URL` ← `https://experthub-backend-staging.onrender.com/api/v1`
   - `VITE_SOCKET_URL` ← `https://experthub-backend-staging.onrender.com`
   - `VITE_STRIPE_PUBLISHABLE_KEY` ← From Stripe TEST keys (Step 6)
7. Click **Deploy**
8. Wait for deployment (2-5 minutes)
9. Copy the deployment URL

### Where to Find Values After Setup:
- **Vercel Dashboard** → Your Project → **Settings** → **Environment Variables**
- Deployed URL shown on project overview

### Next Steps:
- ✅ Record: `STAGING_FRONTEND_URL` = The Vercel domain (e.g., `https://experthub-staging.vercel.app`)
- ✅ You need Vercel API credentials for GitHub Actions:
  - [Vercel Account Settings](https://vercel.com/account/tokens) → Create **Deployment Token**
  - Save as `VERCEL_TOKEN` in GitHub
  - Also need `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from project settings

---

## 4. Google Cloud Console — OAuth Staging Configuration

### Prerequisites:
- Google Cloud Project (create at [console.cloud.google.com](https://console.cloud.google.com/))

### Setup Steps:
1. Create a **new Google Cloud Project** named `ExpertHub Staging`
2. Enable **Google+ API**
3. Go to **Credentials** → **+ Create Credentials** → **OAuth 2.0 Client ID**
4. Choose **Web application**
5. Set **Authorized JavaScript origins**:
   - `https://experthub-staging.vercel.app` (your Vercel staging URL)
6. Set **Authorized redirect URIs**:
   - `https://experthub-backend-staging.onrender.com/api/v1/auth/google/callback`
7. Click **Create**
8. Download the credentials (JSON)
9. Extract:
   - `client_id` → `GOOGLE_CLIENT_ID`
   - `client_secret` → `GOOGLE_CLIENT_SECRET`

### Where to Find It After Setup:
- [Google Cloud Console](https://console.cloud.google.com/) → Your Project → **Credentials** → OAuth 2.0 Client IDs

### Next Steps:
- ✅ Record: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- These go in Render environment variables

---

## 5. Stripe TEST Mode — Staging Payment Configuration

### Prerequisites:
- Stripe account (free at [stripe.com](https://stripe.com/))

### Setup Steps:
1. Log in to [Stripe Dashboard](https://dashboard.stripe.com/)
2. Ensure **TEST MODE** is ON (toggle at top-left)
3. Get TEST keys:
   - **Publishable Key:** Copy from **API Keys** section
   - **Secret Key:** Copy from **API Keys** section
4. Create **Webhook Endpoint**:
   - Go to **Webhooks**
   - Click **+ Add endpoint**
   - URL: `https://experthub-backend-staging.onrender.com/webhooks/stripe/events`
   - Events: Select `payment_intent.succeeded`, `charge.refunded`, `customer.subscription.deleted`
   - Click **Add endpoint**
   - Click the endpoint and copy **Signing Secret** (`whsec_...`)

### Where to Find It After Setup:
- [Stripe Dashboard](https://dashboard.stripe.com/) → **Developers** → **API keys** (TEST mode)
- **Developers** → **Webhooks** → Your endpoint → **Signing Secret**

### Next Steps:
- ✅ Record: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`
- Note: If Stripe Connect capabilities show `charges_enabled: false`, complete platform onboarding (see PHASE 6)

---

## 6. SendGrid Email Staging Configuration

### Prerequisites:
- SendGrid account (free tier at [sendgrid.com](https://sendgrid.com/))

### Setup Steps:
1. Log in to [SendGrid Dashboard](https://app.sendgrid.com/)
2. Go to **Settings** → **API Keys**
3. Click **Create API Key**
   - Name: `ExpertHub Staging`
   - Permissions: Full Access (or specific: Mail Send, Marketing Campaigns, etc.)
4. Copy the API Key (`SG.xxx...`)
5. Verify a **Sender Email**:
   - **Settings** → **Sender Authentication**
   - Add your email or domain
   - Follow verification steps
6. Record the sender email to use

### Where to Find It After Setup:
- [SendGrid Dashboard](https://app.sendgrid.com/) → **Settings** → **API Keys**
- [Sender Authentication](https://app.sendgrid.com/settings/sender_auth/senders)

### Next Steps:
- ✅ Record: `SENDGRID_API_KEY`
- ✅ Set `EMAIL_FROM` = your verified sender email in Render environment

---

## 7. GitHub Environment Variables & Secrets

This is where GitHub Actions finds your staging deployment credentials.

### Setup:
1. Go to your GitHub repo: [MayankGitHub86/Experthub](https://github.com/MayankGitHub86/Experthub)
2. **Settings** → **Environments** → **New environment**
   - Name: `staging`
   - Deployment branches: `main`

### Create GitHub Variables (non-secret):
- **STAGING_API_URL** = `https://experthub-backend-staging.onrender.com`
- **STAGING_FRONTEND_URL** = `https://experthub-staging.vercel.app` (or your domain)

### Create GitHub Secrets:
- **STAGING_DEPLOY_WEBHOOK** = Render deploy hook URL
- **VERCEL_TOKEN** = Vercel deployment token
- **VERCEL_ORG_ID** = From Vercel project settings
- **VERCEL_PROJECT_ID** = From Vercel project settings

### How to Add:
1. **Settings** → **Environments** → **staging** → **Environment secrets** → **Add secret**
2. Enter name and value
3. Repeat for each secret

---

## ✅ QUICK REFERENCE TABLE

| Service | Variable | Type | Generated | External |
|---------|----------|------|-----------|----------|
| MongoDB | `MONGODB_URI` | Secret | ❌ | ✅ Atlas |
| Render | `BASE_URL` | Variable | ✅ Render assigns | - |
| Render | `JWT_SECRET` | Secret | ✅ Generate | - |
| Render | `JWT_REFRESH_SECRET` | Secret | ✅ Generate | - |
| Google | `GOOGLE_CLIENT_ID` | Secret | ❌ | ✅ Google Console |
| Google | `GOOGLE_CLIENT_SECRET` | Secret | ❌ | ✅ Google Console |
| Google | `GOOGLE_REDIRECT_URI` | Variable | ✅ Render URL | - |
| Stripe | `STRIPE_SECRET_KEY` | Secret | ❌ | ✅ Stripe TEST |
| Stripe | `STRIPE_WEBHOOK_SECRET` | Secret | ❌ | ✅ Stripe Webhook |
| SendGrid | `SENDGRID_API_KEY` | Secret | ❌ | ✅ SendGrid |
| Vercel | `VITE_STRIPE_PUBLISHABLE_KEY` | Secret | ❌ | ✅ Stripe TEST |
| GitHub | `STAGING_DEPLOY_WEBHOOK` | Secret | ❌ | ✅ Render |
| GitHub | `VERCEL_TOKEN` | Secret | ❌ | ✅ Vercel |

---

## ⏭️ NEXT PHASE

Once you have completed all external setup:
1. ✅ Confirm all URLs and secrets are recorded
2. ✅ Verify MongoDB Atlas is accepting connections
3. ✅ Verify Render health checks pass
4. ✅ Verify Vercel deployment is live
5. ✅ Proceed to **PHASE 4 — Complete CI/CD Workflow**
