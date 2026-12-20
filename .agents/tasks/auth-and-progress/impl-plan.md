# Implementation Plan: Google sign-in and saved progress (catsu)

Spec: `c:/Users/Leny Bondoc/Documents/GitHub/twork/catsu/.agents/tasks/auth-and-progress-plan.md` (sections 3-7, 9-10). Work only in the worktree `c:/Users/Leny Bondoc/Documents/GitHub/twork/catsu-auth-progress-wt` (branch `feat/auth-and-progress`, clean at 81416c1). Decomposed into 3 FEATs run in order (see `features/FEAT-00N.json`).

Hard constraints: do not edit PDF code (`src/components/project-write-up.tsx`, `project-visual.tsx`, `src/lib/pdf/**`). Do not touch `src/app/(site)/page.tsx`. In `src/components/site-header.tsx` the worktree still has the "Start Lab 1" link (line ~75, committed); remove it in item 7 as part of the header edit (the uncommitted edit lives only in the main checkout). Before writing any Next code read the relevant guides in `node_modules/next/dist/docs/app/` (proxy.md, guides/authentication*.md, route-handlers.md, data-security.md). No secrets in commits. Baseline: 640 pass / 14 fail (13 timeouts in long console tests + `dynamodb-console.test.tsx` "multiple elements"); do not fix them, run touched test files alone.

Commands: build `npm run build`; lint `npm run lint`; types `npx tsc --noEmit`; tests `npx vitest run <paths>`.

- [ ] 1. (plan item 1) Snapshot module: `LabSnapshot`, `LAB_STATE_VERSION` (32 combos = 1), key/read/write/remove (try/catch), `matchesShape`, `isRestorable`, `pickNewer`, `SNAPSHOT_MAX_BYTES`.
      Files: `src/lib/progress/lab-snapshot.ts`, `src/lib/progress/lab-snapshot.test.ts`
      Verify: `npx vitest run src/lib/progress` passes.

- [ ] 2. (item 2) Local-only progress controller + restore. `useLabProgress` (`src/components/cloud/use-lab-progress.ts`, backend interface with local impl), optional `progress` on `CloudContextValue` (`cloud-context.ts`), wire `CloudLab` (`cloud-console.tsx`: place/recent init+report, `tour && !initial`, reopen service, `attempt` key remount, error boundary), `useLabState` in `kit.tsx`, restore/report in `useWriteUp` (`use-write-up.ts`), `finishLab` calls `progress.clear()`, `LabGuide` props `saveStatus`/`onStartOver` (`lab-guide.tsx`), `imageStore.removePrefix` (`src/lib/image-store.ts`), convert `s3-console.tsx:104` and `blob-console.tsx:93`. Add `src/components/cloud/lab-progress.test.tsx` (resume, start over, stateVersion 99 notice).
      Verify: `npx vitest run src/components/cloud src/components/console/s3-console.test.tsx src/components/console/blob-console.test.tsx src/components/console/lab-guide.test.tsx src/lib/progress` passes.

- [ ] 3. (item 3) Convert the other 30 consoles: `useState<T>(createInitialX)` -> `useLabState(createInitialX)` (list in Digest). Leave `insights`/`traces` in `incident-response-aws.tsx` as `useState`.
      Verify: `npx tsc --noEmit`, `npm run lint`, each converted console test file run alone (only dynamodb may fail, pre-existing).

- [ ] 4. (item 4) `src/lib/progress/sim-states.test.ts`: all 32 `createInitial*` JSON round-trip and under limit; raise limit if a finished state exceeds it.
      Verify: `npx vitest run src/lib/progress/sim-states.test.ts`. Phase 1 exit: `npm run lint && npm run build`.

- [ ] 5. (item 5) DB setup: deps (`drizzle-orm`, `postgres`, `zod`, `server-only`; dev `drizzle-kit`, `@electric-sql/pglite`, pinned), `src/server/env.ts`, `src/server/db/client.ts` (`prepare:false`), `src/server/db/schema.ts`, `drizzle.config.ts`, db:* scripts, `.env.example` + `!.env.example` in `.gitignore`, `server-only` alias stub in `vitest.config.ts`, `src/test/test-db.ts` (PGlite). Do item 6's auth schema before generating the first migration.
      Verify: `npx vitest run src/server` smoke test; `npm run build`.

- [ ] 6. (item 6) Better Auth + Google: `src/server/auth.ts`, generated `src/server/db/auth-schema.ts` (`npx @better-auth/cli generate`), `src/app/api/auth/[...all]/route.ts`, `src/lib/account/auth-client.ts`, `account-provider.tsx` (+ test: no provider => signed-out), wrap `src/app/layout.tsx`, `npm run db:generate`. Check better-auth peer deps vs next 16.5.1/react 19.3.1; if unsupported, send a warning and wait. `npm run build` must run without real env (make env validation lazy: only on first server use, so build does not fail).
      Verify: `npx vitest run src/lib/account`, `npm run build`.

- [ ] 7. (item 7) `src/components/account-menu.tsx` (+ test) and header edit in `site-header.tsx` (add control after "My portfolio", remove "Start Lab 1"); `next.config.ts` remotePatterns only if `next/image` used.
      Verify: `npx vitest run src/components/account-menu.test.tsx src/components/site-header*`; lint.

- [ ] 8. (item 8) DAL + route handlers: `src/server/{session,http,validation}.ts`, `src/server/dal/{progress,portfolio,images}.ts`, routes under `src/app/api/{progress/[labId]/[provider],portfolio,portfolio/profile,portfolio/projects/[projectId],portfolio/import,images/[key]}/route.ts`, tests (PGlite, node env, `requireUser` mocked) for every case in plan item 8. Use `RouteContext` + awaited params.
      Verify: `npx vitest run src/server src/app/api`; `npm run build`.

- [ ] 9. (item 9) Remote backend in `useLabProgress`, `src/lib/account/progress-api.ts`, guide status/409/401 UI, test `src/components/cloud/lab-progress-remote.test.tsx` (mock fetch + `useAccount`, fake timers).
      Verify: `npx vitest run src/components/cloud`.

- [ ] 10. (item 10) Portfolio sync in `src/lib/portfolio-store.tsx` (public API unchanged), `src/lib/account/portfolio-api.ts`, sign-out cleanup in `account-provider.tsx`, `src/components/import-progress-dialog.tsx`, `portfolio-dashboard.tsx` notices (minimal), tests.
      Verify: `npx vitest run src/lib/portfolio-store.test.ts src/components/import-progress-dialog.test.tsx src/components/console/s3-console.test.tsx`.

- [ ] 11. (item 11) Remote image source in `src/lib/image-store.ts`, upload in `useWriteUp.finalize`, `src/lib/account/images-api.ts`, tests in `src/lib/image-store.test.ts`. PDF files untouched; `imageStore.get` keeps its signature.
      Verify: `npx vitest run src/lib/image-store.test.ts src/lib/pdf`.

- [ ] 12. (item 12) Replace stock `README.md`; add `SETUP.md` (Google, Neon, local, Vercel, env table, other-host notes). Item 13 is NOT in scope (D4 = signed-out allowed).
      Verify: `npm run lint && npm run build && npx vitest run` shows no failures beyond baseline.

## Digest

Verified in worktree: clean tree; scripts `dev/build/start/lint/test` (`vitest run`); vitest jsdom, alias `@`, `testTimeout 30000`; `.gitignore` ignores `.env*` and `/docs/`. No `src/proxy.ts`, no `src/app/api`, no `drizzle`.
- `src/components/cloud/cloud-console.tsx`: `CloudLab({labId,provider,tour,console})` holds `place`, `recent`, `notice`, builds `CloudContextValue`; `CloudConsole` renders `<CloudLab key={lab} .../>`; `Loading` skeleton; covered by `cloud-console.test.tsx`.
- `src/components/console/cloud-context.ts`: `CloudContextValue` (add optional `progress`).
- `src/components/console/kit.tsx`: `useConsole` (l.40), `useLabFrame` (l.120; `useWriteUp` l.131, `usePortfolio` l.132, `finishLab` l.151, `saveProject` l.163, `<LabGuide>` l.182).
- `src/components/console/use-write-up.ts`: `useWriteUp(labId, provider, tasks)` state `answers, reflection, captured`, refs `startedAt, previouslyDone`; `finalize`.
- `src/components/console/lab-guide.tsx` (`notice` slot ~l.136), test `lab-guide.test.tsx`.
- Consoles with `const [sim,setSim] = useState(...createInitial...)` (line): `console/` asg 159, billing 147, blob 93, cosmos 116, cost 136, dynamodb 152, ec2 219, entra 129, iam 147, s3 104, vm 133, vmss 163; `console/wave2/` container-cicd-aws 237, container-cicd-azure 182, file-pipeline-aws 195, file-pipeline-azure 225, incident-response-aws 2516, incident-response-azure 321, serverless-api-aws 205, serverless-api-azure 197, three-tier-app-aws 398, three-tier-app-azure 312; `console/wave3/` kubernetes-microservices-aws 180, kubernetes-microservices-azure 180, landing-zone-aws 232, landing-zone-azure 168, multi-region-app-aws 151, multi-region-app-azure 169, saga-orchestration-aws 213, saga-orchestration-azure 246, streaming-analytics-aws 182, streaming-analytics-azure 220 (32 total; tests are `console/*-console.test.tsx`, wave dirs covered by sim tests).
- `src/components/site-header.tsx`: "Start Lab 1" link at ~l.75 (remove). `src/app/layout.tsx`: `<PortfolioProvider>{children}</PortfolioProvider>` (wrap with AccountProvider).
- Not touched: PDF files, `src/app/(site)/page.tsx`.
