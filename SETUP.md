# Setup: Google sign-in, database and deployment

This guide needs no coding. It covers the Google OAuth client, the Neon database, running locally, and deploying.

## 1. Google sign-in (Google Cloud Console)

1. Go to https://console.cloud.google.com and sign in with the Google account that should own the app.
2. In the top bar, open the project picker and choose **New project**. Name it "Portfolio Labs", create it, then select it.
3. In the left menu, open **APIs & Services** → **OAuth consent screen** (newer consoles call this **Google Auth Platform**) and click **Get started**.
   - App name: "Portfolio Labs". Support email: yours.
   - Audience: **External**.
   - Contact email: yours. Agree and click **Create**.
4. Open **Clients** → **Create client**. Application type **Web application**, name "Portfolio Labs web".
   - **Authorized JavaScript origins**: `http://localhost:3000`, and your live address when you have it (for example `https://portfolio-labs.vercel.app`).
   - **Authorized redirect URIs**: `http://localhost:3000/api/auth/callback/google` and `https://<your live address>/api/auth/callback/google`.
   - Click **Create** and copy the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client secret** (`GOOGLE_CLIENT_SECRET`). Treat the secret like a password: don't paste it in chat, email or code.
5. **Data access** (scopes): keep the defaults (`openid`, email, profile). No extra scopes are needed, so Google doesn't have to review the app.
6. **Audience**: while the app says "Testing", add your Google address and any testers under **Test users**. When it is ready for everyone, click **Publish app**.

## 2. Database (Neon)

1. Go to https://neon.tech, sign up (Google works), and create a project "portfolio-labs" in a region close to your users.
2. On the dashboard, click **Connect**, choose the **pooled** connection string and copy it. This is `DATABASE_URL` for production.
3. Open **Branches** → **Create branch** "dev" and copy its pooled connection string. Use this one as `DATABASE_URL` on your computer, so testing never touches real users' data.
   - On Vercel you can instead add Neon from the dashboard (**Storage** → **Neon**), which sets `DATABASE_URL` for you.

Any Postgres 15+ database works; Neon is only a suggestion.

## 3. Run locally

1. Copy `.env.example` to `.env.local` and fill in all five values:

   | Name | Value on your computer |
   |---|---|
   | `DATABASE_URL` | the Neon "dev" branch pooled connection string |
   | `BETTER_AUTH_SECRET` | run `npx @better-auth/cli secret` (or `openssl rand -base64 32`) and paste the output |
   | `BETTER_AUTH_URL` | `http://localhost:3000` |
   | `GOOGLE_CLIENT_ID` | from step 1.4 |
   | `GOOGLE_CLIENT_SECRET` | from step 1.4 |

2. `npm install`
3. `npm run db:migrate` creates the tables in the dev branch.
4. `npm run dev`, open http://localhost:3000 and click **Sign in**.

The app builds and runs without these values, but signing in and saving to an account need them. Without them, the API answers with an error and the labs keep saving in the browser.

## 4. Deploy on Vercel

1. Import the GitHub repository in Vercel. The app is at the repository root.
2. Under **Settings** → **Environment Variables**, add the five variables for **Production**: the production `DATABASE_URL`, a new `BETTER_AUTH_SECRET` (don't reuse the local one), `BETTER_AUTH_URL` set to the live `https://` address, and the Google client ID and secret.
   - Preview deployments get a new URL each time, and Google only accepts redirect URIs you listed. The simplest choice is to test sign-in on localhost and production only. If you need previews, give them their own values (and a Neon "preview" branch).
3. Run migrations against the production database before deploying a version that adds migrations. Either run `npm run db:migrate` from your computer with the production `DATABASE_URL`, or set the Vercel Build Command to `npm run db:migrate && npm run build`. Migrations only add tables and columns, so running them before the new code goes live is safe.
4. Add the production address to the Google client's authorized origins and redirect URIs (step 1.4).
5. Open the live site, sign in, start a lab, and check that it resumes in a private window after signing in there too.

## 5. Other Node hosts

- Set the same five environment variables.
- Run `npm install`, `npm run db:migrate`, `npm run build`, then `npm start` (port 3000 by default; set `PORT` to change it).
- Serve the app over HTTPS so the session cookie is marked Secure.
- If a reverse proxy sits in front, forward `X-Forwarded-Host` and `X-Forwarded-Proto`, and set `BETTER_AUTH_URL` to the public address. Saves are rejected with `403` when the browser's `Origin` doesn't match `BETTER_AUTH_URL`.

## 6. Troubleshooting

- **Google shows "redirect_uri_mismatch"**: the redirect URI in the Google client must be exactly `<BETTER_AUTH_URL>/api/auth/callback/google`.
- **"Access blocked: app is in testing"**: add the Google address under **Test users**, or publish the app.
- **Saves fail with 403**: `BETTER_AUTH_URL` doesn't match the address in the browser bar (check `http` vs `https`, `www`, and the port).
- **Errors about a missing table**: run `npm run db:migrate` against the database in `DATABASE_URL`.
- **Removing a user and their data**: delete their row from the `user` table; their progress, projects and screenshots are deleted with it.
