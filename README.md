# ExpertHub

ExpertHub is a consultation marketplace with client, expert, and admin experiences, booking and availability workflows, messaging, and sales/payment views.

## Run the isolated portfolio demo

Requirements: Node.js 20+, npm dependencies installed, and MongoDB Server 8.2 at its standard Windows path (`C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe`). The demo uses its own local replica set on `127.0.0.1:27020` and database `experthub_demo`; it never connects to the regular development database.

From the repository root:

```powershell
npm install
npm run demo
```

The first run creates a local-only `backend/.env.demo` with random JWT secrets, starts MongoDB, idempotently seeds the dedicated demo database, builds the frontend in demo mode, and starts both services. Open `http://localhost:5174`. The API and readiness endpoints are `http://localhost:3003` and `http://localhost:3003/ready`. Keep the terminal open; press Ctrl+C to stop all processes started by the script. It refuses to start if ports 27020, 3003, or 5174 are occupied.

The generated demo Client, Expert, and read-only Admin passwords are in `backend/.demo-credentials.json`. That file is ignored by Git and passwords are not printed to the terminal. The login screen's demo role chooser fills the matching account email; paste the corresponding local password. Demo identities and activity are fictional. Demo mode blocks actual payment creation/refunds and writes performed by the demo admin. Seeded sales entries are synthetic and do not represent Stripe settlements.

To restore the demo dataset, first stop the demo services, start them again with `npm run demo`, and in a second terminal run `npm run demo:reset`. The reset script refuses unless `backend/.env.demo` explicitly identifies `experthub_demo` and `DEMO_MODE=true`; it drops only that database. Seeding without reset is idempotent.

## Google sign-in

The app implements Google OpenID Connect authorization-code flow with PKCE, state/nonce cookies, and server-side signature/claim verification. Google sign-in remains unavailable until OAuth credentials are configured; no simulated login is used. For local testing, create a Google OAuth **Web application** client and set:

- Authorized JavaScript origin: `http://localhost:5174`
- Authorized redirect URI: `http://localhost:3003/api/v1/auth/google/callback`
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the ignored `backend/.env.demo`
- `GOOGLE_REDIRECT_URI=http://localhost:3003/api/v1/auth/google/callback`

Restart the demo after changing the file. For a hosted environment, add that deployment's exact HTTPS frontend origin and backend callback URI in Google Cloud Console, then configure the matching server-side environment values. Never put the client secret in frontend variables. This repository has no configured public host or OAuth client, so a live Google sign-in and public deployment cannot be verified yet.

## Standard development setup

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`, configure a development database and any optional integrations, then run the frontend and backend using the root scripts. The ordinary application backend uses the URI in its selected environment file; do not point demo seeding at it. Never commit environment files, generated credentials, database files, or browser profiles.

Available root scripts include `npm run frontend:dev`, `npm run frontend:build`, `npm run frontend:lint`, `npm run backend:start`, `npm run backend:test`, `npm run demo`, and `npm run demo:reset`.
