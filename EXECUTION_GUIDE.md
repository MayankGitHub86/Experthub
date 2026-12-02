# ExpertHub Staging Deployment — EXECUTION GUIDE

**Current Status:** ✅ **Code & Infrastructure Configuration Complete**  
**GitHub Commits:** 2 new commits pushed
- `b5d6354` - Vercel, Render, Docker staging configs (by Antigravity)
- `db699c6` - Staging setup checklist & milestone report (this session)

**What's Ready:** Everything code-side is configured and verified  
**What's Needed:** External service credentials (you will configure these manually)

---

## 🎯 YOUR IMMEDIATE TASKS

### **STEP 1: Read the Setup Checklist** (10-15 minutes)
File: `STAGING_SETUP_CHECKLIST.md`

This file tells you:
- Exactly which services to set up (7 external services)
- Exact URLs to visit for each
- Exactly what credentials you need
- Exact field names in GitHub Actions configuration

### **STEP 2: Set Up External Services** (1-2 hours)
Follow the checklist in this order:

#### Service 1: MongoDB Atlas Staging Database
- **Why:** Your staging data storage
- **Cost:** Free tier available
- **Time:** 15 minutes
- **Deliverable:** `MONGODB_URI` connection string

#### Service 2: Render Backend Service
- **Why:** Your API server deployment
- **Cost:** Free tier ($0/month for Starter)
- **Time:** 20 minutes
- **Deliverable:** `STAGING_API_URL` (e.g., `https://experthub-staging-api.onrender.com`)

#### Service 3: Vercel Frontend Service
- **Why:** Your frontend deployment
- **Cost:** Free tier ($0/month)
- **Time:** 15 minutes
- **Deliverable:** `STAGING_FRONTEND_URL` (e.g., `https://experthub-staging.vercel.app`)

#### Service 4: Google Cloud OAuth
- **Why:** Google login functionality
- **Cost:** Free tier ($0/month)
- **Time:** 10 minutes
- **Deliverable:** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`

#### Service 5: Stripe TEST Mode
- **Why:** Payment testing
- **Cost:** Free tier ($0/month for testing)
- **Time:** 10 minutes
- **Deliverable:** `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`

#### Service 6: SendGrid Email
- **Why:** Email notifications & verification
- **Cost:** Free tier (100 emails/day)
- **Time:** 10 minutes
- **Deliverable:** `SENDGRID_API_KEY`

#### Service 7: GitHub Environment Configuration
- **Why:** Where GitHub Actions finds your secrets
- **Cost:** Free (included with GitHub)
- **Time:** 5 minutes
- **Deliverable:** 7 variables + 4 secrets configured

### **STEP 3: Trigger GitHub Actions Workflow** (Automatic after Step 2)
Once GitHub secrets are configured:

1. Go to: https://github.com/MayankGitHub86/Experthub/actions
2. Find: "Staging Deployment" workflow
3. Click: "Run workflow" button
4. Watch the deployment happen automatically

### **STEP 4: Get Your Staging URLs** (Automatic, ~10 minutes)
After workflow completes:
- ✅ Backend URL: `https://experthub-staging-api.onrender.com`
- ✅ Frontend URL: `https://experthub-staging.vercel.app`
- ✅ Both should be accessible in browser

### **STEP 5: Test in Browser** (15 minutes)
1. Open: `https://experthub-staging.vercel.app`
2. Test these flows:
   - Sign up with email
   - Log in
   - Browse experts (no booking yet - payments incomplete)
   - View dashboard
   - View profile

### **STEP 6: Provide Deployment Report** (5 minutes)
Once staging is live, give me:
- ✅ Actual Vercel staging URL
- ✅ Actual Render backend URL
- ✅ Screenshots of homepage + login working
- ✅ Any console errors (if any)

---

## 📋 QUICK REFERENCE

### **Services You'll Touch**
| Service | Difficulty | Cost | Time | Required |
|---------|-----------|------|------|----------|
| MongoDB Atlas | Easy | Free | 15m | Yes |
| Render | Easy | Free | 20m | Yes |
| Vercel | Easy | Free | 15m | Yes |
| Google Cloud | Medium | Free | 10m | Yes |
| Stripe | Medium | Free | 10m | Yes |
| SendGrid | Easy | Free | 10m | Yes |
| GitHub | Easy | Free | 5m | Yes |

### **Total Time Estimate**
- Reading checklist: 15 minutes
- External setup: 60-90 minutes
- Workflow execution: 10 minutes
- Testing: 15 minutes
- **Total: ~2 hours**

---

## 🔐 SECURITY NOTES

### **Secrets You'll Create:**
✅ All stored safely in GitHub Secrets (not visible in logs)  
✅ Used only by GitHub Actions  
✅ Never printed or exposed  
✅ Rotated per deployment

### **Never Do:**
❌ Paste secrets in chat  
❌ Share credentials with anyone  
❌ Commit `.env` files with real values  
❌ Use LIVE-mode Stripe keys in staging

---

## ✅ WHAT'S ALREADY DONE

### **Code-Side Configuration:**
✅ Vite frontend build configured  
✅ Express backend server configured  
✅ Docker container ready  
✅ Health checks implemented  
✅ OAuth flow complete  
✅ Stripe integration ready  
✅ Email service integration ready  
✅ GitHub Actions workflow ready  

### **What Works Without External Setup:**
✅ Code builds locally  
✅ Tests pass (289 backend, 37 frontend, 4 Playwright)  
✅ Linting passes (33 warnings, 0 errors)  
✅ Docker builds locally  

### **What Needs External Setup:**
⏳ Database connectivity  
⏳ Live deployment URLs  
⏳ Payment processing  
⏳ Email delivery  
⏳ OAuth login  

---

## ❓ FAQ

### **Q: Can I test locally before deploying?**
**A:** Yes! Backend and frontend are already running locally. The staging deployment is for public testing.

### **Q: What if a service fails to deploy?**
**A:** GitHub Actions will report the error clearly. Usually it's a missing environment variable (workflow will show which one).

### **Q: Can I reuse services from production?**
**A:** No - staging must have separate services. Database, URLs, API keys, all must be separate to avoid affecting production data.

### **Q: What if I make a mistake in setup?**
**A:** Most external services allow you to delete and recreate. No data has been entered yet, so starting fresh is safe.

### **Q: How do I know deployment worked?**
**A:** GitHub Actions shows green checkmark ✅. Frontend URL is accessible. Backend `/ready` endpoint returns 200.

### **Q: Can I test payments in staging?**
**A:** Yes, using Stripe TEST mode. Your test credit card won't be charged.

### **Q: Can I test Google login in staging?**
**A:** Yes, once you've set up the OAuth Client. You'll use your real Google account.

### **Q: What if I need to redeploy?**
**A:** Just run the GitHub Actions workflow again. It's safe to rerun.

---

## 📞 NEXT STEPS

1. **Now:** Read `STAGING_SETUP_CHECKLIST.md`
2. **Next:** Follow each step in order
3. **Then:** Report results with actual URLs
4. **Finally:** Proceed to PHASE 5-10 for full testing

---

## 📚 RELATED DOCUMENTATION

- `STAGING_SETUP_CHECKLIST.md` — Step-by-step external setup
- `STAGING_DEPLOYMENT_GUIDE.md` — Architecture overview
- `MILESTONE_4_STATUS_REPORT.md` — Technical verification
- `.github/workflows/staging.yml` — GitHub Actions automation
- `frontend/vercel.json` — Frontend deployment config
- `backend/Dockerfile` — Backend container definition
- `render.yaml` — Render deployment blueprint

---

**You're 1 decision away from live staging: Choose to execute Steps 1-3 above.**

Good luck! 🚀
