# Portfolio Labs

Portfolio Labs by Tutorials Dojo lets beginners build cloud projects in simulated AWS and Azure consoles, right in the browser. Each finished lab becomes a project page and a PDF write-up for their portfolio. No cloud account or credit card is needed.

Visitors can do every lab without signing in; their progress is kept in that browser. Signing in with Google saves labs in progress, finished projects and screenshots to their account, so they can continue on any device.

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- Better Auth with Google sign-in
- Postgres (Neon in production) through Drizzle ORM
- Vitest and Testing Library

## Run it locally

You need Node.js 20 or newer, a Google OAuth client and a Postgres database. [SETUP.md](SETUP.md) walks through creating both.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in the five values. The table below explains each one.

3. Create the tables:

   ```bash
   npm run db:migrate
   ```

4. Start the app and open http://localhost:3000:

   ```bash
   npm run dev
   ```

Click **Sign in** in the header to check that Google sign-in works.

## Environment variables

| Name | Example | Secret |
|---|---|---|
| `DATABASE_URL` | `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require` | Yes |
| `BETTER_AUTH_SECRET` | output of `npx @better-auth/cli secret` or `openssl rand -base64 32` | Yes |
| `BETTER_AUTH_URL` | `http://localhost:3000` locally, `https://your-domain` in production (no trailing slash) | No |
| `GOOGLE_CLIENT_ID` | `1234-abc.apps.googleusercontent.com` | No, but keep it server-side |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-…` | Yes |

Only server code reads these (`src/server/env.ts`). None of them uses the `NEXT_PUBLIC_` prefix. Never commit `.env.local`; `.gitignore` already ignores it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | All tests, once |
| `npm run db:generate` | Write a SQL migration into `drizzle/` after changing `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `npm run db:studio` | Browse the database |

## Deploy

See [SETUP.md](SETUP.md#deploy-on-vercel) for Vercel and other Node hosts. In short: set the five environment variables on the host, run `npm run db:migrate` against the production database, and add the live address to the Google OAuth client.

## Where things live

- `src/app` routes, including the API under `src/app/api`
- `src/components/console` and `src/components/cloud` the simulated consoles
- `src/components/cloud/use-lab-progress.ts` saving lab progress in the browser and the account
- `src/lib/portfolio-store.tsx` the portfolio, synced to the account when signed in
- `src/lib/account` sign-in state and browser-side API calls
- `src/server` auth, database, validation and data access (server only)
