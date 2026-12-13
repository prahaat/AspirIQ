# AspirIQ Stack

**Status:** API, web and mobile foundations exist; application release gates are not yet in place. Reviewed in the takeover audit on 2026-12-11. Node.js 24.16.0 and npm 11.13.0 were used for local validation; the CI pins Node.js 24.16.0. Dependencies use exact versions in each app's `package.json` and lockfile. Container images are pinned by digest: `node:24.16.0-alpine` (API Dockerfile), `postgres:17-alpine` and `redis:7.4.12-alpine` (Compose). To update an image, change the tag and digest together in one PR.

## Planned components

| Component | Planned stack | Exact versions and commands |
|---|---|---|
| Web | Next.js 16.5.1 (App Router), React 19.3.1, TypeScript 5.x, plain CSS. Tailwind CSS, TanStack Query and Zustand are planned in the design but not installed; see `ADR_DECISION_LOG.md` (proposed ADR 0009) | `npm ci`; `npm run dev`; `npm run lint`; `npm run typecheck`; `npm test`; `npm run build` from `apps/web`. Dev dependencies still use version ranges (debt DEBT-6) |
| API | Node.js 24.16.0, NestJS 12.6.3, TypeScript 6.0.3 | `npm ci`; `npm run build`; `npm start`; `npm test` from `apps/api` |
| Mobile | Expo 58.1.3, React Native 0.88.2, React 19.3.0, TypeScript 6.0.3 | `npm ci`; `npm start`; `npm run format:check`; `npm run lint`; `npm run typecheck`; `npx expo export --platform android` from `apps/mobile` |
| Data/services | PostgreSQL 17 (tested), `pg` 8.23.1, `node-pg-migrate` 9.0.1; Redis 7 with `@redis/client` 6.4.0 (auth rate limits); S3-compatible storage, OpenSearch planned | `npm run db:migrate`; `npm run test:db` against an isolated `aspiriq_test_*` database |

## Required before the first normal merge

- Select and pin supported runtimes, package manager, dependencies, and lockfiles.
- Add executable install, format, lint, unit, integration, build, and applicable E2E commands for each repository part.
- Define supported browser/iOS/Android/device matrices and measurable web accessibility/mobile startup budgets.
- Configure and verify CI, Doc, required security/dependency/static-analysis checks, and any applicable mobile build and deploy workflows.
- Record which standard controls apply and evidence for each; document a reason for every true N/A.
- Assign Technical and Backup Owners in `docs/context.md`; confirm privacy/security owners and approved deployment identity.

API formatting uses Prettier (`npm run format:check`), lint uses ESLint (`npm run lint`), and the Node test runner enforces at least 80% aggregate executed-JavaScript line coverage across loaded `dist` files. This is **not** changed-source-line coverage and does not establish QUALITY-1 compliance; source-mapped changed-line measurement remains required. CI runs a production dependency audit at high severity; license scanning, SAST, comprehensive application tests and release checks remain unconfigured. TypeScript 6 is used instead of the latest major because the selected NestJS Swagger version declares TypeScript 5/6 peer compatibility.

SQL migrations are forward-only, applied in order with the migration tool's history and advisory lock. Each migration runs in its own transaction. `DATABASE_URL` is supplied out of band to a dedicated migration role; production TLS, credentials and access must be approved before deployment. Tests reject database names outside `aspiriq_test_*` and use temporary records. Never edit an applied migration; ship a new forward correction. For this initial additive schema, rolling back the application leaves the unused tables in place; removing data or schema requires an approved backup and reviewed forward migration.

The mobile dependency audit reports three moderate findings in Expo's fingerprint/minimatch dependency chain; no compatible non-breaking npm audit fix was offered. The high-severity audit gate passes, but the findings require reassessment before release.

