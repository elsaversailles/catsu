# Google sign-in and saved progress for Portfolio Labs (catsu)

Status: plan only. No source file has been changed. Every claim about the current code below comes from reading the files named next to it on the `main` branch at commit `81416c1` (plus one uncommitted edit to `src/components/site-header.tsx`, which removes the "Start lab 1" nav link; keep it).

---

## 1. Summary for you (plain language)

**Why refreshing a lab sends you back to the start.** Everything you do inside a lab (the buckets you create, the settings you pick, your answers in the lab guide, your reflection) is kept only in the browser tab's memory. Nothing writes it anywhere. A refresh throws that memory away, so the lab starts over. Only two things survive today, and only on the same browser: your finished projects and profile (saved in the browser's `localStorage`) and the step screenshots (saved in the browser's IndexedDB).

**What the plan does, in order:**

1. **Fix refresh first, with no login needed.** Each lab saves a small "snapshot" of its state to the browser as you work. When the page reloads, the lab puts you back where you were. This alone fixes the bug you reported, even before Google sign-in exists.
2. **Add a database and Google sign-in.** Yes, you need a database to keep progress across devices. The browser can't share data with your other computer or phone. The plan uses a hosted Postgres database and a sign-in library that handles Google for you.
3. **Save to your account when signed in.** The same snapshots, your finished projects, your profile, and your project screenshots are copied to the database. Sign in on another browser and you see the same progress.
4. **Bring existing progress along.** The first time you sign in on a browser that already has finished projects, the site asks whether to add them to your account.

**What you need to do:** answer the questions in section 2, then create a Google OAuth app and a database (step-by-step instructions in section 9; about 20 minutes, no coding).

---

## 2. Decisions needed from you

Each decision lists the options, their trade-offs, and my recommendation. The rest of this plan is written for the recommended option; where another choice changes the work, the work item says so.

### D1. Sign-in library

| Option | Pros | Cons |
|---|---|---|
| **Better Auth** (recommended) | Free, open source, runs inside this app. Google sign-in is built in. Stores users in your own database. The Auth.js (NextAuth) project now recommends it for new projects ([Auth.js README](https://github.com/nextauthjs/next-auth/blob/main/README.md)). Has a Drizzle adapter ([docs](https://better-auth.com/docs/adapters/drizzle)). | Newer library; you own its database tables and upgrades. |
| Auth.js / NextAuth v5 | Well known, many examples. | Now in maintenance mode under the Better Auth team; v5 stayed in beta. |
| Clerk | Fastest setup, hosted sign-in screens and user admin. | Paid above the free tier, user data lives with Clerk, adds a third-party dependency to every page. |
| Supabase Auth | Comes with a database and file storage in one account. | Ties auth, DB and storage to one vendor; its client libraries replace parts of the data layer below. |

**Recommendation: Better Auth.** It keeps users and progress in one database you control and costs nothing.

### D2. Database, host, and query layer

| Option | Pros | Cons |
|---|---|---|
| **Postgres on Neon + Drizzle ORM** (recommended) | Free tier, serverless, one-click integration with Vercel, "branches" give you a separate dev database without installing anything. Drizzle is TypeScript-first, has plain SQL migrations, and works with Better Auth. | Free tier has storage and compute limits (fine for this app's size). |
| Postgres on Supabase + Drizzle | Also free tier, includes file storage for screenshots. | Second dashboard to learn if you don't use Supabase Auth. |
| Postgres + Prisma | Popular, good tooling. | Heavier (generated client, separate engine), slower cold starts on serverless. |
| SQLite (Turso) | Very cheap and simple. | Weaker fit for JSON columns and concurrent writes; fewer hosting integrations. |

**Recommendation: Neon Postgres with Drizzle ORM** and the `postgres` (postgres.js) driver, so the code runs on any Node host, not only Vercel.

### D3. Where the app is deployed

The repo has no deployment config. The README is the stock Next.js one that points to Vercel, and `.gitignore` already ignores `.vercel`. **Assumption: Vercel**, with the database on Neon through the Vercel Marketplace. Nothing in the code depends on Vercel. On another Node host (Render, Fly, a VM), the same environment variables apply and section 10 lists the differences.

### D4. Can signed-out visitors still do labs?

| Option | Effect |
|---|---|
| **Yes, progress is saved on that browser only** (recommended) | Nothing changes for current visitors. The lab shows "Saved on this browser. Sign in to keep it on every device." Sign-in is an upgrade, not a gate. |
| No, sign-in is required to start a lab | Simpler data model (no local-only mode), but every visitor must have a Google account before trying anything. Adds work item 13 (a route guard). |

**Recommendation: allow signed-out use.** Today the site promises "No cloud account or credit card needed" (`src/app/layout.tsx` metadata), and the refresh fix in Phase 1 works without login anyway.

### D5. When progress is saved

| Option | Effect |
|---|---|
| **Continuously, a moment after each change** (recommended) | Every action (create a bucket, save an answer, type in the reflection) is saved to the browser within about half a second and to your account within about 2 seconds. Refresh loses at most the last couple of seconds. |
| Only when a task is completed | Fewer saves, but anything between tasks is lost on refresh: a half-typed reflection, a wrong setting you were about to fix, an answer you saved for the current task. |

**Recommendation: continuous, debounced.** Lab state only changes on discrete clicks, so the number of saves stays small.

### D6. Where project screenshots are stored in your account

Screenshots are JPEG images captured at each finished task (`src/lib/capture.ts`, quality 0.82). Each is roughly 50 to 300 KB; a finished lab has about 6 to 10.

| Option | Pros | Cons |
|---|---|---|
| **In the Postgres database, in their own table** (recommended for launch) | No second service or credentials. One backup covers everything. | Uses database storage; Neon's free tier will fill after a few hundred finished labs. |
| An object store (Vercel Blob, S3, Supabase Storage) | Cheap for lots of images, served by a CDN. | Another account, another secret, and access control for private images. |
| Don't sync screenshots | Least work. | PDFs downloaded on a second device have no screenshots. |

**Recommendation: database table now, with the code behind one small module so it can move to object storage later.** Only screenshots of *finished projects* are uploaded. Screenshots of a lab you are still working on stay on the device where they were taken (see Risk R5).

---

## 3. What exists today (findings)

### 3.1 Stack and commands

- Next.js `16.5.1`, React `19.3.1`, TypeScript, Tailwind v4, Vitest 5 with jsdom (`package.json`).
- `next.config.ts` turns on `cacheComponents: true` and `partialPrefetching: true`. This matters for auth: with Cache Components, reading `cookies()` outside a `<Suspense>` boundary is a build error (`node_modules/next/dist/docs/app/guides/authentication-with-cache-components.md`, "Step 2").
- Commands: `npm run dev`, `npm run build`, `npm run lint`, `npm test` (= `vitest run`). Single test file: `npx vitest run <path>`.
- `vitest.setup.ts` clears `localStorage` after every test. `vitest.config.ts` sets `testTimeout: 30_000` and the `@` alias to `src`.
- **Baseline test status (measured):** `npm test` gives 640 passed, 14 failed. 13 failures are `TestTimeoutError` in the long "walk through the whole lab" console tests when all 72 files run in parallel. One is a real failure: `src/components/console/dynamodb-console.test.tsx` ("Found multiple elements with the text: The Orders table was deleted."). These failures exist before any change. Implementers must compare against this list and should verify touched files by running them alone, for example `npx vitest run src/components/console/s3-console.test.tsx`.
- No API routes, server actions, database, `proxy.ts`, or `.env` files exist.

### 3.2 Next.js 16 rules this plan follows

Read from `node_modules/next/dist/docs/app/`:

- `getting-started/proxy.md`: Middleware is renamed **Proxy** (`src/proxy.ts`). It is for quick optimistic checks only, not for session validation or database work.
- `guides/authentication.md`: verify the session close to the data, in a **Data Access Layer** (DAL) marked `import "server-only"`. Lists Better Auth and Auth.js among supported libraries.
- `guides/authentication-with-cache-components.md`: components that read the session must sit behind `<Suspense>`; never read `cookies()` inside `"use cache"`; re-verify the session in every Route Handler and Server Action.
- `guides/data-security.md`: only the DAL should read `process.env` secrets; non-`NEXT_PUBLIC_` env vars never reach the browser. Server Actions get an automatic Origin-vs-Host CSRF check; **Route Handlers do not**, so this plan adds its own check.
- `getting-started/route-handlers.md` and `api-reference/file-conventions/route.md`: Route Handlers live in `route.ts`; a `GET` that reads cookies or the request is dynamic; dynamic `params` is a Promise and the `RouteContext<'/path/[param]'>` helper types it.
- `guides/environment-variables.md`: `.env.local` for local secrets; `NEXT_PUBLIC_` values are frozen at build time.

### 3.3 Where every piece of state lives

| # | State | Where it lives now | Shape | Survives refresh today? | Plan |
|---|---|---|---|---|---|
| S1 | **Simulated cloud resources and lab settings** (buckets, policies, VMs, tables, chosen region, site title, ...) | `const [sim, setSim] = useState(createInitial…State)` in each of the 32 lab consoles (list in the Digest). Example: `src/components/console/s3-console.tsx` line 104, type `S3SimState` in `src/lib/console/s3-sim.ts` (`{ buckets, siteTitle, tagline, successfulVisits }`). | Plain JSON objects (arrays, strings, numbers, booleans). `Map`/`Set` appear only as local variables inside sim functions. | **No** | Save: browser + account |
| S2 | **Which lab task you are on** ("current step") | Not stored. Computed from S1: `labTasks(sim)` in each sim (for S3, `tasksForBucket` in `s3-sim.ts`), then `guideFocus(tasks, answers)` in `src/lib/labs/write-up.ts` picks the first task that is not done or whose answer is missing. | Derived | No | Restored automatically by saving S1 + S3 |
| S3 | **Write-up answers** (one per finished task) | `answers` `useState` in `useWriteUp`, `src/components/console/use-write-up.ts` | `Record<taskId, string>` | No | Save: browser + account |
| S4 | **Closing reflection** | `reflection` `useState` in `useWriteUp` | `{ intro, hardest, rewarding }` strings | No | Save: browser + account |
| S5 | **Lab start time** (for "minutes spent") | `startedAt` ref in `useWriteUp` | epoch ms | No | Save: browser + account |
| S6 | **Which tasks have a screenshot** | `captured` `useState` in `useWriteUp` | `string[]` of task ids | No | Save: browser + account |
| S7 | **Draft screenshots** | IndexedDB `portfolio-labs` / store `images`, key `draft:<labId>:<provider>:<taskId>` (`src/lib/image-store.ts`, `draftImageKey` in `write-up.ts`) | JPEG data URL strings | Yes, same browser | Keep local only (D6) |
| S8 | **Console Home vs. inside the service, recently opened services** | `place`, `recent` `useState` in `CloudLab`, `src/components/cloud/cloud-console.tsx` | `"home" \| "service"`, `string[]` | No | Save: browser + account (used to reopen the service on resume) |
| S9 | Current page inside a console (bucket list, edit policy page, ...) and flash message | `view`, `flash` in `useConsole`, `src/components/console/kit.tsx` | per-console union types | No | **Not saved.** On resume the lab reopens the service at its entry page (the same page you get from Console Home). Restoring deep pages risks crashes when the page points at something that no longer matches. |
| S10 | Half-typed form fields inside console pages (bucket name being typed, policy editor text) and the answer textarea before "Save answer" | Local `useState` in many sub-components (e.g. `CreateBucketView` in `s3-console.tsx`, `AnswerForm` in `lab-guide.tsx`) | strings | No | Not saved (draft input; same as most web forms) |
| S11 | Tour state (driver.js spotlight) | `useLabTour`, `src/components/console/lab-tour.ts`; the intro runs once on mount | Transient | No | Not saved. On resume the intro tour is skipped; "Show me" still works. |
| S12 | Provider choice on a lab page (AWS vs Azure radio) | `selected` `useState` in `src/components/lab-launcher.tsx` | `"aws" \| "azure"` | No | Not saved. The URL `/console/<provider>?lab=<labId>` already carries it once the lab starts. |
| S13 | "Finished" screen after "Finish lab" | `finished` `useState` in `useLabFrame` (`kit.tsx`) | `CompletedProject \| null` | No | Not saved. The project itself is saved (S14); on finish the in-progress snapshot is deleted, so reopening the lab starts a new attempt, as today. |
| S14 | **Finished projects** | `localStorage["portfolio-labs:portfolio:v1"]` via `PortfolioProvider` (`src/lib/portfolio-store.tsx`), `saveProject` | `PortfolioData = { version: 1, profile, projects: CompletedProject[] }` (`src/lib/labs/types.ts`) | Yes, same browser | Save: browser + account |
| S15 | **Portfolio profile** (display name, headline) | Same key, `updateProfile`, edited in `src/components/portfolio-dashboard.tsx` | `{ displayName, headline }` | Yes, same browser | Save: browser + account |
| S16 | **Project screenshots** | IndexedDB, key `project:<projectId>:<taskId>` (`projectImageKey`), copied from drafts in `useWriteUp.finalize`, read by `src/components/project-write-up.tsx` for the PDF | JPEG data URLs | Yes, same browser | Save: browser + account (D6) |
| S17 | Clear-portfolio undo backup | `localStorage["portfolio-labs:portfolio:backup"]` | serialized `PortfolioData` | Yes | Keep local; when signed in, undo also re-uploads |
| S18 | Extra per-lab UI state in the incident-response AWS lab (Logs Insights query text, traces filter) | `insights`, `traces` `useState` in `src/components/console/wave2/incident-response-aws.tsx` lines 2520-2521 | objects | No | Not saved (query editors, like S10) |

**Root cause of the reported bug:** S1 and S3 to S6 live only in React state, and `CloudLab` is remounted on every page load (`<CloudLab key={lab} …/>` at the end of `cloud-console.tsx`). Nothing reads or writes them anywhere else.

**Why this is fixable without touching the 32 sim modules:** every console already funnels its state through one `useState` call for `sim`, and the guide's "current step" is derived from `sim` plus `answers`. Swapping that one `useState` for a hook that restores and reports the state is enough. The consoles all render inside `CloudContext` (`src/components/console/cloud-context.ts`), which is the natural place to pass the saved snapshot in. Consoles rendered *without* that context (all existing per-console tests) keep today's behavior.

**Rendering note:** the console pages wrap `CloudConsole` in `<Suspense>` and read `?lab=` with `useSearchParams` (`src/app/(console)/console/aws/page.tsx`), so the console only renders in the browser. Reading `localStorage` synchronously while it mounts is safe; `aws-frame.tsx` already relies on this for `window.matchMedia`.

---

## 4. Target design

### 4.1 Overview

```
Browser                                              Server (Next.js route handlers)        Postgres
───────                                              ───────────────────────────────        ────────
AccountProvider (session via Better Auth client) ──► /api/auth/[...all]  (Better Auth) ───► user, session, account, verification
PortfolioProvider (localStorage, unchanged API) ───► /api/portfolio/*      ─┐
CloudLab → LabProgress controller                ──► /api/progress/[labId]/[provider] ├─► DAL (server-only) ─► lab_progress,
   ├─ local snapshot (localStorage)                                        │                     portfolio_profile,
   └─ remote snapshot (when signed in)            ──► /api/images/[key]     ─┘                     completed_project, project_image
```

- The browser keeps working exactly as today when signed out; `localStorage`/IndexedDB stay the source of truth on the device.
- When signed in, the browser copy acts as a cache and the database is the source of truth. All writes go to both.
- All server access goes through Route Handlers under `src/app/api/`, which call a DAL in `src/server/`. Route Handlers (not Server Actions) are used for every save because autosave needs `fetch(…, { keepalive: true })` when the tab closes, and because they are easy to unit test.

### 4.2 Lab progress snapshot (the unit that gets saved)

One snapshot per user, per lab, per provider:

```ts
// src/lib/progress/lab-snapshot.ts
export interface LabSnapshot {
  format: 1;                       // shape of this envelope
  labId: LabId;
  provider: Provider;
  stateVersion: number;            // LAB_STATE_VERSION[labId][provider] when saved
  sim: unknown;                    // S1, the console's sim state, stored as JSON
  answers: Record<string, string>; // S3
  reflection: { intro: string; hardest: string; rewarding: string }; // S4
  startedAt: number;               // S5
  captured: string[];              // S6
  place: "home" | "service";       // S8
  recent: string[];                // S8
  updatedAt: number;               // client clock, ms; used to pick the newer copy
  revision: number;                // server revision this copy is based on (0 = never synced)
  dirty: boolean;                  // local only: has changes not yet confirmed by the server
}
```

- Local storage key: `portfolio-labs:lab:<labId>:<provider>:v1`.
- Size limit: 256 KB of JSON per snapshot, checked on the client before saving and on the server on receipt. Work item 4 measures every lab's real size and adjusts the limit if a lab needs more.

**Versioning when a lab changes.** `LAB_STATE_VERSION: Record<LabId, Record<Provider, number>>` in `lab-snapshot.ts` starts at `1` for all 32 combinations. Rule (also written as a comment next to the map): bump the number when you change a lab's sim state shape, its task ids, or its question ids. On load, a snapshot is discarded (lab starts fresh, with the notice "This lab was updated since your last visit, so it starts from the beginning.") when any of these holds:

1. `stateVersion` differs from the current map value;
2. `sim` fails a structural check against the console's fresh `createInitial…()` result: it must be a plain object with the same top-level keys, and each key's value must have the same JSON kind (array / object / string / number / boolean / null) as the fresh state;
3. reading the snapshot throws for any reason (bad JSON, missing fields).

A discarded server snapshot is overwritten by the next save, so stale data does not linger.

### 4.3 Save and load rules

**On opening a lab** (`CloudLab` mounts):

1. Read the local snapshot synchronously.
2. If signed in, show the existing loading skeleton (the `Loading` component in `cloud-console.tsx`) and `GET /api/progress/<labId>/<provider>`, with a 5 second timeout. If the request fails or times out, continue with the local copy and show "Couldn't reach your account. Your work is saved on this browser and will sync when you're back online."
3. Pick the copy to resume from:
   - only one exists: use it;
   - both exist: use the one with the larger `updatedAt`. If the local one wins and is `dirty`, push it to the server immediately with its `revision` as the base.
4. Validate (4.2). Mount the console with the chosen snapshot passed through `CloudContext`.
5. If a snapshot was restored: skip the intro tour; if `place` was `"service"` and `recent[0]` is set, reopen that service through the existing `openService` (it lands on the service's entry page, S9).

**While working:**

- Each part (sim, write-up fields, place/recent) reports changes to the controller. The controller merges them into the snapshot, sets `updatedAt = Date.now()`, `dirty = true`.
- Local write: debounced 300 ms.
- Server write (signed in only): debounced 2 s after the last change, at most one request in flight; changes made during a request are sent after it finishes. `PUT` body `{ baseRevision, snapshot }`. On `200 { revision }`, store the new revision and clear `dirty` if nothing changed meanwhile.
- On `visibilitychange` to hidden and on `pagehide`: write local immediately, and if dirty and signed in, send the server `PUT` with `keepalive: true`. Browsers cap keepalive bodies at 64 KB; a bigger snapshot may not arrive, and the `dirty` local copy is pushed on the next visit (step 3 above).

**Conflicts (two tabs or two devices):**

- The server keeps an integer `revision` per row. A `PUT` only succeeds when `baseRevision` equals the stored revision (`UPDATE … WHERE revision = $base`), then increments it. A mismatch returns `409` with the server's snapshot.
- On `409`, the lab pauses server saves (local saves continue) and shows a banner in the lab guide: "This lab was changed in another tab or device." with two buttons: **Load the other version** (remount the lab from the server snapshot) and **Keep this version** (retry the `PUT` with `baseRevision` set to the server's revision, overwriting it).
- Two tabs on the same browser share one local key; the last write wins locally, and the server revision check catches the conflict when signed in. No cross-tab locking is added.

**Session expired:** a `401` stops server saves, keeps local `dirty` copies, and shows "You're signed out. Sign in to save this lab to your account." with a sign-in link that returns to the current URL. After sign-in, the dirty copy is pushed by the normal load rules.

**Finishing a lab:** after `saveProject` succeeds in `useLabFrame.finishLab` (`kit.tsx`), delete the snapshot locally and on the server (`DELETE /api/progress/<labId>/<provider>`). The project is stored in the portfolio, and reopening the lab starts a new attempt, as today.

**Starting over:** refreshing currently acts as "restart". After this change it won't, so the lab guide gets a **Start over** button (with a confirm step: "Start this lab again? Your resources, answers and reflection for this lab are deleted. Finished projects in your portfolio are kept."). It deletes the snapshot locally and on the server, deletes this lab's draft screenshots (`draft:<labId>:<provider>:*`), and remounts `CloudLab` by changing its `key`.

### 4.4 Auth design (Better Auth + Google)

- **Server instance** `src/server/auth.ts` (`import "server-only"`): `betterAuth({ database: drizzleAdapter(db, { provider: "pg", schema }), socialProviders: { google: { clientId, clientSecret, prompt: "select_account" } }, baseURL: env.BETTER_AUTH_URL, secret: env.BETTER_AUTH_SECRET })`. Google is the only sign-in method; email/password stays off.
- **Route handler** `src/app/api/auth/[...all]/route.ts`: `export const { GET, POST } = toNextJsHandler(auth)`. Google's redirect URI is therefore `<site URL>/api/auth/callback/google`.
- **Browser client** `src/lib/account/auth-client.ts`: `createAuthClient()` from `better-auth/react`. Sign in: `authClient.signIn.social({ provider: "google", callbackURL: <current path + search> })`. Sign out: `authClient.signOut()`.
- **Session:** Better Auth's database-backed sessions, stored in an httpOnly cookie (Secure in production, SameSite=Lax by default). Keep the library's default lifetime (7 days, refreshed on use) unless you ask otherwise.
- **Reading the session on the server:** only inside Route Handlers, through `requireUser()` in the DAL (`auth.api.getSession({ headers: await headers() })`). No layout or page reads the session, so pages stay static under Cache Components and the Suspense rule (3.2) never comes into play.
- **Reading the session in the browser:** `AccountProvider` (`src/lib/account/account-provider.tsx`, client component) calls `authClient.useSession()` and exposes `useAccount(): { status: "loading" | "signed-in" | "signed-out"; user: { id, name, email, image } | null; signIn(); signOut() }`. When there is no provider (existing tests), `useAccount()` returns `{ status: "signed-out", user: null, … }`, so every current test keeps working unchanged.
- **Protected vs public routes (D4 = signed-out allowed):** every page stays public. Data routes are protected: every `/api/progress/*`, `/api/portfolio/*`, `/api/images/*` handler returns `401` without a valid session. No `proxy.ts` is needed. (If you choose sign-in required, see work item 13.)
- **Header UI** (`src/components/site-header.tsx`, inside the existing `<nav aria-label="Main navigation">` after "My portfolio"):
  - loading: a fixed-size placeholder so the header doesn't jump;
  - signed out: a **Sign in** button (Google "G" icon + "Sign in"), styled like the existing nav links;
  - signed in: the Google profile picture (or initials) as a button that opens a small menu with the name, email, and **Sign out**.
- **Inside the consoles** (they don't use `SiteHeader`): a one-line save status in the lab guide, above the task list (the guide already has a `notice` slot, `lab-guide.tsx` line 136):
  - signed out: "Saved on this browser. **Sign in** to keep your progress on every device."
  - signed in: "Saving…" / "Saved to your account" / the offline, 401, or 409 messages from 4.3.
- **Signed-out experience:** identical to today, plus refresh-safe progress on that browser and the prompts above.
- **Sign out:** removes this browser's copies of account data (portfolio key, backup key, all `portfolio-labs:lab:*` keys, the IndexedDB image store, the owner marker) so the next person on a shared computer starts clean. Unsynced (`dirty`) lab snapshots are pushed first, with a 3 second limit; if pushing fails, the menu asks "Some progress hasn't reached your account yet. Sign out anyway?".

### 4.5 Database schema

Postgres. Better Auth's four tables (`user`, `session`, `account`, `verification`) are generated by its CLI. The app adds four tables; all ids are `text` to match Better Auth's `user.id`.

```sql
-- One row per user, lab, provider. The resume point.
create table lab_progress (
  user_id        text not null references "user"(id) on delete cascade,
  lab_id         text not null,           -- one of the 16 LabId values (validated in code)
  provider       text not null,           -- 'aws' | 'azure'
  state_version  integer not null,
  snapshot       jsonb not null,          -- LabSnapshot without `dirty`
  revision       integer not null default 1,
  started_at     timestamptz not null,
  updated_at     timestamptz not null default now(),
  primary key (user_id, lab_id, provider)
);

-- The portfolio profile (S15).
create table portfolio_profile (
  user_id       text primary key references "user"(id) on delete cascade,
  display_name  text not null,
  headline      text not null,
  updated_at    timestamptz not null default now()
);

-- Finished projects (S14). `data` is the CompletedProject JSON.
create table completed_project (
  user_id       text not null references "user"(id) on delete cascade,
  project_id    text not null,            -- e.g. 'static-website-aws' (CompletedProject.id)
  lab_id        text not null,
  provider      text not null,
  data          jsonb not null,
  completed_at  timestamptz not null,
  updated_at    timestamptz not null default now(),
  primary key (user_id, project_id)
);
create index completed_project_user_completed_idx on completed_project (user_id, completed_at desc);

-- Project screenshots (S16, D6).
create table project_image (
  user_id       text not null references "user"(id) on delete cascade,
  image_key     text not null,            -- 'project:<projectId>:<taskId>'
  content_type  text not null,            -- 'image/jpeg'
  bytes         bytea not null,           -- max 1 MB, enforced in code
  updated_at    timestamptz not null default now(),
  primary key (user_id, image_key)
);
```

- The primary keys start with `user_id`, so "everything for this user" queries use them; no other index is needed at this size.
- `CompletedProject.id` is `<labId>-<provider>` (`finishLab` in `kit.tsx`), so a re-finished lab replaces its project, matching `saveProject`'s current replace-by-id behavior.
- The schema lives in `src/server/db/schema.ts` (app tables) and `src/server/db/auth-schema.ts` (generated by `npx @better-auth/cli generate`). `drizzle-kit generate` writes SQL migrations into `drizzle/` (committed). `drizzle-kit migrate` applies them.
- Deleting a user (by hand in the database for now) removes all their data through `on delete cascade`.

### 4.6 API (all JSON, all require a session unless noted)

| Method and path | Body | Returns |
|---|---|---|
| `GET/POST /api/auth/*` | Better Auth | (public) |
| `GET /api/progress/[labId]/[provider]` | | `200 { snapshot, revision }` or `404` |
| `PUT /api/progress/[labId]/[provider]` | `{ baseRevision: number, snapshot: LabSnapshot }` | `200 { revision }`, `409 { snapshot, revision }`, `413` if too large |
| `DELETE /api/progress/[labId]/[provider]` | | `204` |
| `GET /api/portfolio` | | `200 { profile \| null, projects: CompletedProject[] }` |
| `PUT /api/portfolio/profile` | `{ displayName, headline }` | `200` |
| `PUT /api/portfolio/projects/[projectId]` | `CompletedProject` | `200` |
| `DELETE /api/portfolio` | | `204` (clears profile, projects, images) |
| `POST /api/portfolio/import` | `{ profile?, projects: CompletedProject[], labs: LabSnapshot[] }` | `200 { imported: { projects, labs } }` |
| `PUT /api/images/[key]` | raw JPEG (`Content-Type: image/jpeg`) | `204` |
| `GET /api/images/[key]` | | JPEG bytes, `Cache-Control: private, max-age=31536000, immutable` keyed by updated_at, or `404` |

Every handler does, in this order: Origin check (for non-GET) → `requireUser()` → validate params and body with zod → call the DAL with `user.id` taken from the session (never from the request) → respond.

### 4.7 Security

- **Secrets:** `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `DATABASE_URL` live only in `.env.local` (local) and the host's environment settings (production). None has the `NEXT_PUBLIC_` prefix. Only `src/server/env.ts` reads `process.env`; it validates them with zod at startup and fails with a clear message when one is missing. `src/server/**` files start with `import "server-only"`.
- **CSRF:** the session cookie is SameSite=Lax, so other sites can't send it with `POST`/`PUT`/`DELETE`. In addition, `assertSameOrigin(request)` in `src/server/http.ts` rejects non-GET requests whose `Origin` header is missing or doesn't match `BETTER_AUTH_URL`'s origin (`403`). Bodies must be `application/json` (or `image/jpeg` for images), which a plain HTML form can't send. Better Auth applies its own origin checks to `/api/auth/*`.
- **Authorization:** every DAL function takes `userId` as its first argument and every query filters on it; there is no endpoint that accepts a user id. Tests assert that user A can't read or overwrite user B's rows.
- **Input validation:** `labId` must be one of the 16 ids from `LABS` (`src/lib/labs/catalog.ts`); `provider` `aws|azure`; `projectId` must equal `<labId>-<provider>` for a known pair; image keys must match `^project:[a-z0-9-]+-(aws|azure):[a-z0-9-]+$`. Size limits: snapshot 256 KB (from work item 4), project 64 KB, import 2 MB, image 1 MB. Strings in `CompletedProject` are length-capped (e.g. 5 000 chars per answer).
- **Rendering stored content:** the existing UI renders project text as React text nodes (no `dangerouslySetInnerHTML`); keep it that way.
- **Rate limiting:** not added at launch. The debounce keeps normal traffic small; revisit if abuse appears (R7).

### 4.8 Moving existing browser data into the account

- `localStorage["portfolio-labs:owner"]` records which user id this browser's data belongs to.
- On the first signed-in load in a browser, `AccountSync` (inside `PortfolioProvider`) runs:
  - **owner marker equals the user:** fetch `/api/portfolio`, write it to localStorage (server wins), done.
  - **owner marker missing and the browser has data** (any project, a profile different from `emptyPortfolio`, or any `portfolio-labs:lab:*` key): show a dialog: "We found work saved on this browser: N finished projects and M labs in progress. Add it to your Google account?" Buttons: **Add to my account** / **Not now**.
    - Add: `POST /api/portfolio/import` with everything, then upload project screenshots found in IndexedDB, then set the owner marker and reload the portfolio from the server. Merge rules on the server: a project replaces the stored one only if its `completedAt` is newer; the profile is taken from the browser only if the account has no profile yet; a lab snapshot replaces the stored one only if its `updatedAt` is newer.
    - Not now: set the owner marker, replace the local portfolio with the account's, and keep a copy of the browser data under `portfolio-labs:portfolio:unclaimed` so it isn't destroyed; the portfolio page shows "You have work from before you signed in. Add it to your account" which reopens the dialog.
  - **owner marker is a different user** (signed out by session expiry, not by the menu): don't import; replace local data with the account's.
- The import endpoint is idempotent (same merge rules), so retrying after a failure is safe.

---

## 5. Environment variables

| Name | Example | Where used | Secret? |
|---|---|---|---|
| `DATABASE_URL` | `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require` | `src/server/db/client.ts`, `drizzle.config.ts` | Yes |
| `BETTER_AUTH_SECRET` | 32+ random bytes, base64 (`npx @better-auth/cli secret` or `openssl rand -base64 32`) | `src/server/auth.ts` | Yes |
| `BETTER_AUTH_URL` | `http://localhost:3000` locally, `https://your-domain` in production | `src/server/auth.ts`, `src/server/http.ts` | No |
| `GOOGLE_CLIENT_ID` | `1234-abc.apps.googleusercontent.com` | `src/server/auth.ts` | No (but keep server-side) |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-…` | `src/server/auth.ts` | Yes |

`.env.example` (committed, no real values) lists all five. `.gitignore` currently ignores `.env*`, so work item 5 adds the line `!.env.example`.

---

## 6. Work breakdown

Each item leaves the app building and its tests passing. "Verify" lines use the real commands. Run single test files rather than the whole suite to avoid the parallel timeouts listed in 3.1; run `npm run build` and `npm run lint` at the end of each phase.

### Phase 1: Progress survives refresh (no login, no database)

- [ ] **1. Snapshot module.**
      Create `LabSnapshot`, `LAB_STATE_VERSION` (all 32 = 1, with the bump rule as a comment), `snapshotKey(labId, provider)`, `readLocalSnapshot`, `writeLocalSnapshot`, `removeLocalSnapshot` (all wrapped in try/catch like `portfolio-store.tsx` does, since storage can be blocked), `matchesShape(saved, fresh)` (4.2 rule 2), `isRestorable(snapshot, labId, provider, freshSim)`, `pickNewer(local, remote)`, and `SNAPSHOT_MAX_BYTES = 256 * 1024`.
      Files: `src/lib/progress/lab-snapshot.ts`, `src/lib/progress/lab-snapshot.test.ts`.
      Verify: `npx vitest run src/lib/progress` passes. Tests cover: round-trip through localStorage; wrong version rejected; missing/extra top-level key rejected; array-vs-object mismatch rejected; corrupt JSON returns null; `pickNewer` picks larger `updatedAt` and handles nulls; oversized snapshot is not written.

- [ ] **2. Lab progress controller and restore in the unified console, wired for the static website lab (AWS and Azure).**
      Depends on 1.
      - Add `useLabProgress(labId, provider)` in `src/components/cloud/use-lab-progress.ts`: reads the local snapshot once, holds the current snapshot in a ref, exposes `initial` (validated later by the console, see below), `report(part)` (merges `{ sim }`, `{ answers, reflection, startedAt, captured }`, or `{ place, recent }`), debounced local writes (300 ms), flush on `visibilitychange`/`pagehide`, `reset()`, `discard(reason)`, and `status` for the guide line. No server code yet; design the internal "backend" as an interface with a local implementation so item 9 can add the remote one.
      - Extend `CloudContextValue` in `src/components/console/cloud-context.ts` with an optional `progress?: { initial: LabSnapshot | null; report(part): void; clear(): void; reset(): void; discard(reason: string): void; status: SaveStatus }` (`clear` deletes the snapshot without remounting; `reset` deletes it and remounts fresh). Optional keeps every existing context consumer compiling.
      - In `CloudLab` (`src/components/cloud/cloud-console.tsx`): call `useLabProgress`; initialize `place`/`recent` from `initial`; report them on change; pass `tour && !initial` as `tour`; after mount, if `initial?.place === "service"` and `initial.recent[0]`, call `openService` for that service; on `reset()` bump a local `attempt` counter used as the `key` of the inner console so it remounts fresh; wrap the inner console in an error boundary that discards a restored snapshot and remounts fresh if rendering throws (Risk R2).
      - Add `useLabState<S>(createInitial: () => S)` to `src/components/console/kit.tsx`: with no `cloud.progress`, it behaves exactly like `useState(createInitial)`. With progress, its initializer calls `createInitial()`, uses `initial.sim` when `isRestorable` passes, otherwise calls `discard("This lab was updated since your last visit, so it starts from the beginning.")` and uses the fresh state; an effect reports `{ sim }` on every change.
      - In `useWriteUp` (`src/components/console/use-write-up.ts`): initialize `answers`, `reflection`, `captured`, `startedAt`, and `previouslyDone` (the set of task ids already done in the restored sim, so restored tasks don't trigger new screenshots) from `cloud.progress.initial` when present; report changes. Read the context with `useCloud()`.
      - In `useLabFrame` (`kit.tsx`): after `saveProject(project)` in `finishLab`, call `cloud?.progress?.clear()`, so the completion view stays visible and the snapshot is gone.
      - In `LabGuide` (`src/components/console/lab-guide.tsx`): add optional props `saveStatus?: ReactNode` (rendered next to the existing `notice`) and `onStartOver?: () => void` (a "Start over" text button at the bottom of the task list, with an inline confirm using the wording in 4.3). `useLabFrame` passes both only when `cloud?.progress` exists. Start over also deletes `draft:<labId>:<provider>:*` images: add `imageStore.removePrefix(prefix)` to `src/lib/image-store.ts`.
      - Convert the two static website consoles: `src/components/console/s3-console.tsx` line 104 and `src/components/console/blob-console.tsx` line 93, `useState<…>(createInitial…)` → `useLabState(createInitial…)`.
      Files: the files named above, plus a new test `src/components/cloud/lab-progress.test.tsx`.
      Verify:
      - `npx vitest run src/components/cloud src/components/console/s3-console.test.tsx src/components/console/blob-console.test.tsx src/components/console/lab-guide.test.tsx src/lib/progress` passes (the s3 "walks through the full static website lab" test already times out on a full parallel run; it must pass when run with this command).
      - New test (pattern: `cloud-console.test.tsx`, `renderConsole` from `test-helpers.tsx`): render `<CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} />`, open S3, create bucket `ana-portfolio-site`, answer the first question with `answerQuestions(user, 1)`, flush timers, `unmount()`, render again: the guide shows `1 of 6 tasks complete`, the S3 bucket list (not Console Home) is showing and lists `ana-portfolio-site`, and the first answer is kept. A second test: click "Start over", confirm, and the guide shows `0 of 6 tasks complete`. A third: write a snapshot with `stateVersion: 99` and the lab starts fresh with the "was updated" notice.
      - Manual: `npm run dev`, open `/labs/static-website`, start the AWS lab, create a bucket, upload `index.html`, answer the questions, press F5. You land on the same task with the bucket and answers present.

- [ ] **3. Convert the other 30 consoles to `useLabState`.**
      Depends on 2. Same one-line change (`useState(createInitialX)` → `useLabState(createInitialX)`; drop the explicit generic only if TypeScript needs it) in each file listed in the Digest under "Consoles". `incident-response-aws.tsx` also has `insights`/`traces` state at lines 2520-2521: leave those as `useState` (S18).
      Files: 30 console files (Digest).
      Verify: `npx tsc --noEmit` passes; `npm run lint` passes; run each converted console's test file alone, e.g. `npx vitest run src/components/console/ec2-console.test.tsx`, and compare with the baseline list in 3.1 (only `dynamodb-console.test.tsx` may still fail, with its pre-existing error). Manual: in `npm run dev`, refresh mid-lab in one wave-2 and one wave-3 lab on each provider and confirm resume.

- [ ] **4. Every sim state is JSON-safe and within the size limit.**
      Depends on 1. Add one table-driven test that, for each of the 32 `createInitial…` functions (import from `src/lib/console/**`), checks `JSON.parse(JSON.stringify(s))` deep-equals `s` and that the size is under `SNAPSHOT_MAX_BYTES`. Also run each lab's existing "walk through the whole lab" sim test path to a finished state where a sim test already builds one (e.g. the `*-sim.test.ts` files) and assert the finished state's size. If any lab exceeds 256 KB, raise the limit to the measured maximum × 2 and record the number in this document.
      Files: `src/lib/progress/sim-states.test.ts`.
      Verify: `npx vitest run src/lib/progress/sim-states.test.ts` passes and prints the largest size.

**Phase 1 exit check:** `npm run lint`, `npm run build` succeed; the manual refresh check from item 2 passes on both providers.

### Phase 2: Database and Google sign-in

- [ ] **5. Database setup.**
      Install `drizzle-orm`, `postgres`, `zod`, `server-only`; dev: `drizzle-kit`, `@electric-sql/pglite`. Pin exact versions in `package.json` like the existing pinned deps. Create `src/server/env.ts` (zod-validated env from section 5), `src/server/db/client.ts` (`drizzle(postgres(env.DATABASE_URL, { prepare: false }))`; `prepare: false` is required with Neon's pooled URL), `src/server/db/schema.ts` (the four app tables in 4.5, Drizzle syntax), `drizzle.config.ts`, scripts `"db:generate": "drizzle-kit generate"`, `"db:migrate": "drizzle-kit migrate"`, `"db:studio": "drizzle-kit studio"`. Add `.env.example` and `!.env.example` to `.gitignore`. In `vitest.config.ts`, alias `server-only` to an empty module `src/test/server-only-stub.ts` (the real package throws outside a React Server environment). Add `src/test/test-db.ts`: creates a PGlite database, runs the `drizzle/` migrations, returns a Drizzle instance; tests that use it start with `// @vitest-environment node`.
      The `user` table referenced by foreign keys comes from item 6; do items 5 and 6 together before generating the first migration, or generate the auth schema first.
      Files: `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `drizzle.config.ts`, `drizzle/*` (generated), `src/server/env.ts`, `src/server/db/client.ts`, `src/server/db/schema.ts`, `src/test/server-only-stub.ts`, `src/test/test-db.ts`, `vitest.config.ts`.
      Verify: `npm run db:generate` creates SQL in `drizzle/`; `npm run db:migrate` against your Neon dev branch succeeds; `npx vitest run src/server` passes a smoke test that migrates PGlite and inserts/reads one `lab_progress` row; `npm run build` passes.

- [ ] **6. Better Auth with Google.**
      Install `better-auth` (pinned; check its peer dependency range accepts `next@16.5.1` and `react@19.3.1`, and read its Next.js integration page for the installed version before writing code). Create `src/server/auth.ts` (4.4), generate `src/server/db/auth-schema.ts` with `npx @better-auth/cli generate`, include it in the Drizzle schema and generate the migration. Add `src/app/api/auth/[...all]/route.ts`. Create `src/lib/account/auth-client.ts` and `src/lib/account/account-provider.tsx` (`AccountProvider`, `useAccount` with the signed-out default when no provider exists). Wrap the root: in `src/app/layout.tsx`, `<AccountProvider><PortfolioProvider>{children}</PortfolioProvider></AccountProvider>`.
      Files: as listed, plus `package.json`, `drizzle/*`.
      Verify: `npm run build` passes (no "cookies() outside Suspense" error, since no page reads the session). With real env vars: `npm run dev`, open `http://localhost:3000/api/auth/get-session` → `null`; complete a Google sign-in started from the browser console with `authClient.signIn.social({ provider: "google" })` → `get-session` shows your user, and a row exists in `user` (check with `npm run db:studio`). Unit test `src/lib/account/account-provider.test.tsx`: `useAccount()` without provider returns signed-out.

- [ ] **7. Sign-in and sign-out UI.**
      Depends on 6. Add the header control from 4.4 to `src/components/site-header.tsx` (keep the uncommitted removal of the "Start lab 1" link). New component `src/components/account-menu.tsx` holds the button and menu (keyboard accessible: button with `aria-haspopup="menu"`, Escape closes, focus returns to the button). Sign-in uses `callbackURL` = current path and search. Use a plain `<img>` or `next/image` for the Google avatar; if `next/image`, add `lh3.googleusercontent.com` to `images.remotePatterns` in `next.config.ts`.
      Files: `src/components/site-header.tsx`, `src/components/account-menu.tsx`, `src/components/account-menu.test.tsx`, maybe `next.config.ts`.
      Verify: `npx vitest run src/components/account-menu.test.tsx` passes (signed-out shows "Sign in"; signed-in shows the name in the menu; Sign out calls `signOut`; mock `useAccount`). Manual: sign in from `/labs`, return to `/labs`, avatar visible; sign out, "Sign in" visible.

### Phase 3: Saving to the account

- [ ] **8. Data access layer and API routes.**
      Depends on 5, 6. Create `src/server/session.ts` (`requireUser()` → `{ id } ` or throws a 401 response), `src/server/http.ts` (`assertSameOrigin`, `json`, `readJson(request, schema, maxBytes)`), `src/server/validation.ts` (zod schemas: `labIdSchema` built from `LABS`, `providerSchema`, `labSnapshotSchema`, `completedProjectSchema` mirroring `CompletedProject` in `src/lib/labs/types.ts`, `profileSchema`, `imageKeySchema`), and DAL modules `src/server/dal/progress.ts` (`getProgress`, `saveProgress` with the revision check, `deleteProgress`), `src/server/dal/portfolio.ts` (`getPortfolio`, `saveProfile`, `saveProject`, `clearPortfolio`, `importLocalData` with the merge rules in 4.8), `src/server/dal/images.ts` (`putImage`, `getImage`). Every DAL function takes `db` and `userId` first (inject `db` so tests can pass PGlite). Add the Route Handlers from 4.6 under `src/app/api/progress/[labId]/[provider]/route.ts`, `src/app/api/portfolio/route.ts`, `src/app/api/portfolio/profile/route.ts`, `src/app/api/portfolio/projects/[projectId]/route.ts`, `src/app/api/portfolio/import/route.ts`, `src/app/api/images/[key]/route.ts`. Type `params` with `RouteContext<…>` and `await` it.
      Files: as listed, plus tests `src/server/dal/*.test.ts` and `src/app/api/**/route.test.ts`.
      Verify: `npx vitest run src/server src/app/api` passes. Tests (node environment, PGlite, `requireUser` mocked): user A's PUT then GET round-trips; user B gets 404 for A's lab and can't overwrite it; stale `baseRevision` → 409 with the server copy; unknown `labId` → 400; snapshot over the limit → 413; missing/foreign `Origin` on PUT → 403; no session → 401; import merge keeps the newer project and doesn't overwrite an existing profile; `DELETE /api/portfolio` removes projects and images. `npm run build` passes.

- [ ] **9. Sync lab progress to the account.**
      Depends on 2, 8. Add the remote backend to `useLabProgress` (in `src/components/cloud/use-lab-progress.ts`, with fetch helpers in `src/lib/account/progress-api.ts`) following every rule in 4.3: load and pick newer with a 5 s timeout and loading skeleton, 2 s debounced PUT with one in flight, keepalive flush, 409 banner with the two buttons, 401 message with a sign-in link, DELETE on finish and on Start over. Signed-out behavior is unchanged from Phase 1. Show the status line in the guide.
      Files: `src/components/cloud/use-lab-progress.ts`, `src/lib/account/progress-api.ts`, `src/components/console/lab-guide.tsx` (banner rendering if not done through `saveStatus`), tests `src/components/cloud/lab-progress-remote.test.tsx`.
      Verify: `npx vitest run src/components/cloud` passes. Tests mock `fetch` and `useAccount` (signed in): newer remote snapshot is resumed over an older local one; a dirty newer local snapshot is resumed and PUT; changes trigger one PUT after the debounce (use fake timers); 409 shows the banner and "Keep this version" retries with the server revision; 401 shows the sign-in message; finishing the lab sends DELETE.
      Manual (the acceptance check you asked for): sign in on browser 1, start the static website lab on AWS, finish three tasks and answer their questions, refresh → same task. Open browser 2 (or a private window), sign in with the same Google account, open `/console/aws?lab=static-website` → same three tasks done, same answers.

- [ ] **10. Sync the portfolio, first-sign-in import, and sign-out cleanup.**
      Depends on 7, 8. In `src/lib/portfolio-store.tsx`, keep the public API of `usePortfolio()` unchanged. Add an internal `AccountSync` effect that reads `useAccount()`:
      - signed in: run the 4.8 logic (owner marker, import dialog, fetch and write to localStorage);
      - after each `saveProject` / `updateProfile` / `clearPortfolio` (and undo), also call the matching endpoint when signed in (profile updates debounced 1 s, since `portfolio-dashboard.tsx` calls `updateProfile` on every keystroke). Failures keep the local change and show a small "Not saved to your account yet. Retry" notice on the portfolio page;
      - on sign-out (from `AccountProvider.signOut`): push dirty lab snapshots (3 s limit), then remove the local keys listed in 4.4 and call `imageStore.clear()`.
      The import dialog is a new component `src/components/import-progress-dialog.tsx`, rendered by `PortfolioProvider` so it appears on any page.
      Files: `src/lib/portfolio-store.tsx`, `src/lib/account/portfolio-api.ts`, `src/lib/account/account-provider.tsx`, `src/components/import-progress-dialog.tsx`, `src/components/portfolio-dashboard.tsx` (the "unclaimed work" link and retry notice), tests `src/lib/portfolio-store.test.ts` (extend), `src/components/import-progress-dialog.test.tsx`.
      Verify: `npx vitest run src/lib/portfolio-store.test.ts src/components/import-progress-dialog.test.tsx src/components/console/s3-console.test.tsx` passes (the s3 test proves the signed-out path is unchanged). Manual: signed out, finish the static website lab; sign in → dialog appears with "1 finished project"; choose Add → `/portfolio` on browser 2 shows the project.

- [ ] **11. Sync project screenshots.**
      Depends on 8, 10. In `src/lib/image-store.ts`, add an optional remote source set by `AccountProvider` when signed in: `get(key)` falls back to `GET /api/images/<key>` for `project:` keys missing locally and caches the result; `useWriteUp.finalize` (`src/components/console/use-write-up.ts`) uploads each kept `project:` image after copying it. The import in item 10 uploads existing `project:` images. Draft images stay local.
      Files: `src/lib/image-store.ts`, `src/components/console/use-write-up.ts`, `src/lib/account/images-api.ts`, tests `src/lib/image-store.test.ts`.
      Verify: `npx vitest run src/lib/image-store.test.ts src/lib/pdf/render.test.ts` passes. Manual: finish a lab on browser 1 (signed in), download the PDF on browser 2 → screenshots present.

### Phase 4: Documentation and release

- [ ] **12. Setup docs and deployment.**
      Replace the stock README with: what the app is, `npm install`, copying `.env.example` to `.env.local`, the Google and Neon steps from section 9 (or a link to a new `docs/SETUP.md`; note `/docs/` is git-ignored as "internal planning docs", so put it at `SETUP.md` in the repo root instead), `npm run db:migrate`, `npm run dev`, and the deployment steps in section 10.
      Files: `README.md`, optionally `SETUP.md`.
      Verify: a fresh clone following only the README reaches a working Google sign-in locally.

- [ ] **13. Only if you choose "sign-in required" (D4).**
      Add `src/proxy.ts` that redirects requests to `/console/:path*` without the Better Auth session cookie (use Better Auth's cookie helper for the installed version, e.g. `getSessionCookie(request)`) to `/sign-in?callbackURL=…`; add a simple `src/app/(site)/sign-in/page.tsx` with the Google button; change the launcher button text in `src/components/lab-launcher.tsx` to "Sign in to start" when signed out. Remove the local-only path from `useLabProgress`. Per `getting-started/proxy.md`, the proxy only checks that the cookie exists; the API routes still verify the session.
      Verify: signed out, visiting `/console/aws?lab=static-website` lands on `/sign-in`; after sign-in, it returns to the lab. Update `src/components/lab-launcher.test.tsx` for the new button text.

---

## 7. Acceptance criteria (whole feature)

1. Signed out: start the static website lab (AWS), create a bucket, upload `index.html`, answer two questions, refresh → the guide shows the same task, the bucket and answers are there, and the intro tour does not replay. Same on Azure.
2. Signed in on browser 1: complete some steps, refresh → same step. Sign in on browser 2 with the same account → same progress within a few seconds of the last change on browser 1.
3. Finishing a lab saves the project to the account; `/portfolio` on browser 2 lists it and its PDF has screenshots.
4. "Start over" resets the lab on all devices; finished projects stay.
5. Editing the same lab in two tabs shows the conflict banner instead of silently losing work.
6. Signing out removes this browser's copy of account data; signing back in restores it.
7. First sign-in on a browser with old local projects offers to import them; accepting adds them to the account.
8. Calling any `/api/progress`, `/api/portfolio`, `/api/images` endpoint without a session returns 401; another user's data is never returned (covered by tests in item 8).
9. `npm run lint` and `npm run build` succeed; all new tests pass; the existing suite has no failures beyond the baseline list in 3.1.

---

## 8. Risks and how the plan handles them

- **R1. A lab's state shape changes after release.** Handled by `LAB_STATE_VERSION` plus the structural check (4.2). Cost: learners mid-lab restart that lab. Reviewers should check that any PR touching a `*-sim.ts` state type or task ids bumps the version.
- **R2. A restored state passes the shape check but has values a console doesn't expect** (e.g. an older nested shape). Mitigation: bump the version when nested shapes change. Additional safety net: wrap the inner console in a React error boundary inside `CloudLab` that, on a render error with a restored snapshot, discards it and remounts fresh with the "was updated" notice. Include this in item 2.
- **R3. Better Auth's API differs in the installed version** from what this plan names (`toNextJsHandler`, `signIn.social`, `getSessionCookie`, CLI commands). The implementer must read the docs for the exact installed version and keep the behavior described here.
- **R4. Better Auth peer dependencies lag Next 16.5 / React 19.3.** Check before installing (item 6). If it doesn't support them yet, stop and ask rather than forcing installs.
- **R5. Draft screenshots don't follow you across devices.** A lab started on device A and finished on device B has no screenshots for tasks done on A. The project still saves; those sections show no image (existing behavior when capture fails). Uploading drafts too is a possible later change.
- **R6. Keepalive body limit (64 KB).** Large snapshots may not reach the server when a tab closes; the dirty local copy is pushed on the next visit on that browser. Progress made in a tab closed seconds after the last change and never reopened on that browser may be missing on other devices.
- **R7. Abuse / storage growth.** Size limits per request; one row per lab per user; images capped at 1 MB. Add rate limiting if usage warrants.
- **R8. Baseline test timeouts** hide regressions when the whole suite runs. Run touched files alone, as each Verify line says.
- **R9. Google "Testing" mode.** Until the OAuth app is published, only listed test users can sign in (section 9, step 6).

---

## 9. Setup steps for you (no coding)

### 9.1 Google sign-in (Google Cloud Console)

1. Go to https://console.cloud.google.com and sign in with the Google account that should own the app.
2. Top bar → project picker → **New project**. Name it "Portfolio Labs". Create, then select it.
3. Left menu → **APIs & Services** → **OAuth consent screen** (newer consoles call this **Google Auth Platform**). Click **Get started**.
   - App name: "Portfolio Labs". Support email: yours.
   - Audience: **External**.
   - Contact email: yours. Agree and **Create**.
4. **Clients** → **Create client** → Application type **Web application**, name "Portfolio Labs web".
   - **Authorized JavaScript origins**: `http://localhost:3000` and, when you have it, your live address (e.g. `https://portfolio-labs.vercel.app`).
   - **Authorized redirect URIs**: `http://localhost:3000/api/auth/callback/google` and `https://<your live address>/api/auth/callback/google`.
   - **Create**. Copy the **Client ID** and **Client secret**. Treat the secret like a password: don't paste it in chat, email, or the code.
5. **Data access** (scopes): leave the defaults (`openid`, email, profile). No extra scopes are needed, so Google review is not required.
6. **Audience**: while it says "Testing", add your Google address (and any testers) under **Test users**. When ready for everyone, click **Publish app**.

### 9.2 Database (Neon)

1. Go to https://neon.tech, sign up (you can use Google), create a project "portfolio-labs", region close to your users.
2. On the dashboard, **Connect** → choose the **pooled** connection string → copy it. This is `DATABASE_URL` for production.
3. **Branches** → **Create branch** "dev" → copy its pooled connection string. This is `DATABASE_URL` for your computer, so testing never touches real users' data.
   - If you deploy on Vercel, you can instead add Neon from the Vercel dashboard (**Storage** → **Neon**), which fills in `DATABASE_URL` for you.

### 9.3 Local development

1. In the `catsu` folder, copy `.env.example` to `.env.local` and fill in the five values (section 5). For `BETTER_AUTH_SECRET`, run `npx @better-auth/cli secret` and paste the output. `BETTER_AUTH_URL` is `http://localhost:3000`.
2. `npm install`
3. `npm run db:migrate` (creates the tables in your dev branch)
4. `npm run dev`, open http://localhost:3000, click **Sign in**.

---

## 10. Deployment (assumed Vercel)

1. Import the GitHub repo in Vercel; Root Directory `catsu` if the repo root is the parent folder.
2. Project → **Settings** → **Environment Variables**: add the five variables for Production (production database URL, `BETTER_AUTH_URL` = the live https address) and, if you use Preview deployments, separate values for Preview (a Neon "preview" branch). Preview URLs change per deployment, so Google sign-in on previews needs each URL added to Google's redirect list; simplest is to test sign-in only on localhost and production.
3. Migrations: run `npm run db:migrate` against the production `DATABASE_URL` before deploying a version with new migrations (from your computer, or set the Vercel Build Command to `npm run db:migrate && npm run build`). Migrations in this plan only add tables and columns, so running them before the new code is live is safe.
4. Add the production address to Google's authorized origins and redirect URIs (9.1 step 4).
5. Other Node hosts: same variables; run `npm run build` then `npm start`; put the app behind HTTPS so the session cookie is Secure; if a reverse proxy changes the host, make sure it forwards `X-Forwarded-Host`/`X-Forwarded-Proto` and that `BETTER_AUTH_URL` is the public address (the Origin check in 4.7 compares against it).

---

## 11. Later ideas (not in this plan)

Progress badges ("Resume", "3 of 6 tasks") on `/labs` and the lab pages; restoring the exact console page (S9); uploading draft screenshots; account deletion and data export pages; a privacy policy page for the Google consent screen.

---

## Digest

What was verified during planning:

- Build/test commands from `package.json`: `npm run build`, `npm run lint`, `npm test` (`vitest run`), single file `npx vitest run <path>`.
- `npm test` today: **72 files, 654 tests: 640 passed, 14 failed.** Timeouts (parallel load) in: `asg-console.test.tsx` (2), `billing-console.test.tsx`, `ec2-console.test.tsx`, `iam-console.test.tsx`, `s3-console.test.tsx` ("walks through the full static website lab and saves the project"), `wave3/landing-zone-azure.test.tsx`, `wave3/saga-orchestration-azure.test.tsx`, `wave2/file-pipeline-aws.test.tsx`, `wave2/serverless-api-aws.test.tsx`, `wave2/serverless-api-azure.test.tsx`, `wave2/three-tier-app-aws.test.tsx`, `wave2/three-tier-app-azure.test.tsx`. Real failure: `dynamodb-console.test.tsx` ("Found multiple elements with the text: The Orders table was deleted.").
- `npm run build` was not run during planning.
- Uncommitted change present: `src/components/site-header.tsx` (6 lines removed, the "Start lab 1" link). Don't revert it.

Files and the blocks to change:

- `src/components/cloud/cloud-console.tsx`
  - `export function CloudLab({ labId, provider, tour = true, console: Console = LAB_CONSOLES[labId][provider] })`: holds `const [place, setPlace] = useState<"home" | "service">("home")`, `const [recent, setRecent] = useState<string[]>([])`, `openService`, `goHome`, and the `value` memo with `tour`. Renders `<CloudContext.Provider value={value}><Console /></CloudContext.Provider>`.
  - `export function CloudConsole({ provider })`: `return <CloudLab key={lab} labId={lab} provider={provider} />;`.
  - `function Loading()` is the skeleton to reuse while the remote snapshot loads.
  - Covered by `src/components/cloud/cloud-console.test.tsx` (renders `CloudLab` with `tour={false}` and `console={S3Console}` through `renderConsole`).
- `src/components/console/cloud-context.ts`: `export interface CloudContextValue { labId; provider; script; currentService; place; registerEntry; openService; goHome; home; notice; clearNotice; tour }` and `useCloud()`. Add optional `progress`.
- `src/components/console/kit.tsx`
  - `export function useConsole<View>(initialView, options)`: `useState<View>(initialView)`, `useState<Flash>(null)`; not changed.
  - `export function useLabFrame<View>({ labId, provider, tasks, console: state, productLabel, resources, buildProject })`: calls `useWriteUp(labId, provider, tasks)`, `usePortfolio().saveProject`, `useLabTour({ enabled: Boolean(cloud?.tour), …, firstTask: tasks[0] })`; `async function finishLab()` ends with `saveProject(project); setFinished(project);`; builds `<LabGuide … notice={whereToGo || undefined} onShowMe=… />`. Add `useLabState` here and pass `saveStatus`/`onStartOver`.
  - Shared by `LabConsoleFrame` (Tailwind frame) and `AwsConsoleFrame` (`src/components/console/aws/aws-frame.tsx`, `const { lab, cloud, finished, onHome, guide } = useLabFrame(props)`).
- `src/components/console/use-write-up.ts`: `export function useWriteUp(labId, provider, tasks)` with `useState<Record<string,string>>({})` answers, `useState<Reflection>({ intro: "", hardest: "", rewarding: "" })`, `useState<string[]>([])` captured, `startedAt = useRef<number|null>(null)` set in an effect, `previouslyDone = useRef<Set<string>>(new Set())`, the capture effect on newly done tasks, `saveAnswer`, `updateReflection`, `finalize(projectId)` (copies `draftImageKey` → `projectImageKey` via `imageStore.copy`). Covered indirectly by every console test and `src/lib/labs/write-up.test.ts`.
- `src/components/console/lab-guide.tsx`: `export function LabGuide({ labNumber, labTitle, notice, onShowMe, tasks, questions, answers, onAnswer, reflection, onReflectionChange, canFinish, onFinish, finishing, finished })`; `{notice && <div className="mt-4">{notice}</div>}` at line 136; `{completeCount} of {tasks.length} tasks complete` at line 140. Covered by `src/components/console/lab-guide.test.tsx`.
- `src/lib/image-store.ts`: `export const imageStore = { put, get, remove, copy, clear }` over IndexedDB `portfolio-labs`/`images`, in-memory fallback `memory` Map when IndexedDB is missing (tests). Add `removePrefix` and the remote fallback.
- `src/lib/portfolio-store.tsx`: keys `STORAGE_KEY = "portfolio-labs:portfolio:v1"`, `BACKUP_KEY = "portfolio-labs:portfolio:backup"`, event `CHANGE_EVENT = "portfolio-labs:change"`; `emptyPortfolio`; `readPortfolio(raw)`; `writePortfolio`; `backupAndClearPortfolio`; `restorePortfolio`; `PortfolioProvider` using `useSyncExternalStore(subscribeToPortfolio, getStoredPortfolio, getServerPortfolio)`; context value `{ portfolio, hydrated, saveProject, updateProfile, clearPortfolio }`. Covered by `src/lib/portfolio-store.test.ts` and `savedProjects()` in `src/components/console/test-helpers.tsx` (reads the v1 key directly, so the key must not change).
- `src/app/layout.tsx`: `<body …><PortfolioProvider>{children}</PortfolioProvider></body>`; wrap with `AccountProvider`.
- `src/components/site-header.tsx`: client component; `const { portfolio, hydrated } = usePortfolio();`; `<nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-1.5">` with "Labs" and "My portfolio" links. No existing test.
- `src/components/portfolio-dashboard.tsx`: `usePortfolio()` at line 107; `clearPortfolio()` with undo state at lines 108-123; `updateProfile({ displayName })` line 213 and `updateProfile({ headline })` line 226 fire on every keystroke.
- `src/components/lab-launcher.tsx` (only for item 13): `useState<Provider>("aws")`, button `router.push(option.consoleHref)`. Covered by `src/components/lab-launcher.test.tsx` (mocks `next/navigation`).
- `next.config.ts`: `cacheComponents: true`, `partialPrefetching: true`, a `redirects()` from `/labs/:lab/:provider(aws|azure)` to `/console/:provider?lab=:lab`, `turbopack` rules. Add `images.remotePatterns` only if `next/image` is used for avatars.
- `vitest.config.ts`: `resolve.alias { "@": ./src }`, `test { environment: "jsdom", setupFiles: ["./vitest.setup.ts"], clearMocks, testTimeout: 30_000, execArgv: ["--no-experimental-webstorage"] }`. Add the `server-only` alias. `vitest.setup.ts` clears `localStorage` after each test when `window` exists.
- `.gitignore`: contains `.env*` and `/docs/`; add `!.env.example`.
- **Consoles** (each has exactly one `const [sim, setSim] = useState…(createInitial…)` to replace with `useLabState`; line numbers as read):
  - `src/components/console/s3-console.tsx:104` `useState<S3SimState>(createInitialSimState)` (item 2)
  - `src/components/console/blob-console.tsx:93` `useState<BlobSimState>(createInitialBlobState)` (item 2)
  - item 3: `asg-console.tsx:159` (`AsgState`), `billing-console.tsx:147` (`BudgetsState`), `cosmos-console.tsx:116` (`CosmosState`), `cost-console.tsx:136` (`CostState`), `dynamodb-console.tsx:152` (`DynamoState`), `ec2-console.tsx:219` (`Ec2State`), `entra-console.tsx:129` (`EntraState`), `iam-console.tsx:147` (`IamState`), `vm-console.tsx:133` (`VmState`), `vmss-console.tsx:163` (`VmssState`); `wave2/container-cicd-aws.tsx:237`, `wave2/container-cicd-azure.tsx:182` (`CicdState`), `wave2/file-pipeline-aws.tsx:195`, `wave2/file-pipeline-azure.tsx:225` (`FilePipelineState`), `wave2/incident-response-aws.tsx:2516`, `wave2/incident-response-azure.tsx:321` (`IncidentState`), `wave2/serverless-api-aws.tsx:205`, `wave2/serverless-api-azure.tsx:197` (`ServerlessState`), `wave2/three-tier-app-aws.tsx:398`, `wave2/three-tier-app-azure.tsx:312` (`ThreeTierState`); `wave3/kubernetes-microservices-aws.tsx:180` (untyped `useState(createInitialKubernetesMicroservicesAwsState)`), `wave3/kubernetes-microservices-azure.tsx:180` (`AksShopState`), `wave3/landing-zone-aws.tsx:232` (`LandingZoneState`), `wave3/landing-zone-azure.tsx:168` (untyped), `wave3/multi-region-app-aws.tsx:151` (`MultiRegionState`), `wave3/multi-region-app-azure.tsx:169` (untyped), `wave3/saga-orchestration-aws.tsx:213`, `wave3/saga-orchestration-azure.tsx:246` (`SagaState`), `wave3/streaming-analytics-aws.tsx:182`, `wave3/streaming-analytics-azure.tsx:220` (`StreamingAnalyticsState`). All paths under `src/components/console/`. Each has a sibling `*.test.tsx`.
- Sim modules (read, not changed): `src/lib/console/*.ts`, `src/lib/console/wave2/*.ts`, `src/lib/console/wave3/*.ts`. `S3SimState = { buckets: Bucket[]; siteTitle; tagline; successfulVisits: string[] }`, `createInitialSimState()`, `labTasks(state)`, `buildProjectFromSim(state, completedAt, documentation)` in `s3-sim.ts`. `Map`/`Set` appear only as local variables in these files.
- `src/lib/labs/types.ts`: `Provider`, the 16-member `LabId` union, `CompletedProject`, `ProjectWriteUp`, `PortfolioProfile`, `PortfolioData { version: 1; profile; projects }`. The zod schemas in item 8 mirror these.
- `src/lib/labs/write-up.ts`: `draftImageKey(labId, provider, taskId) = "draft:<labId>:<provider>:<taskId>"`, `projectImageKey(projectId, taskId) = "project:<projectId>:<taskId>"`, `guideFocus(tasks, answers)`, `isAnswerValid` (min 20 chars).
- `src/lib/labs/scripts.ts:221`: `consoleHref(labId, provider) = "/console/<provider>?lab=<labId>"`.
- Test helpers: `src/components/console/test-helpers.tsx` exports `renderConsole(ui)` (wraps in `PortfolioProvider`), `guide()`, `answerQuestions(user, count)`, `fillReflection`, `finishLab`, `savedProjects()`, `completedCount()`. Console tests mock `@/lib/capture` with `captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT")`.
- Next.js docs used: `node_modules/next/dist/docs/app/guides/authentication.md`, `guides/authentication-with-cache-components.md`, `guides/data-security.md`, `guides/server-actions.md` (CSRF check, line 83), `guides/environment-variables.md`, `getting-started/proxy.md`, `getting-started/route-handlers.md`, `api-reference/file-conventions/route.md`.
- New files (none exist yet): `src/lib/progress/lab-snapshot.ts`, `src/lib/progress/sim-states.test.ts`, `src/components/cloud/use-lab-progress.ts`, `src/lib/account/{auth-client.ts,account-provider.tsx,progress-api.ts,portfolio-api.ts,images-api.ts}`, `src/components/{account-menu.tsx,import-progress-dialog.tsx}`, `src/server/{env.ts,auth.ts,session.ts,http.ts,validation.ts}`, `src/server/db/{client.ts,schema.ts,auth-schema.ts}`, `src/server/dal/{progress.ts,portfolio.ts,images.ts}`, `src/app/api/**/route.ts`, `src/test/{server-only-stub.ts,test-db.ts}`, `drizzle.config.ts`, `drizzle/`, `.env.example`.
