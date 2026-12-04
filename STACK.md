# AspirIQ Stack

**Status:** Pre-implementation. This file records the user-selected target stack, not a verified application toolchain. The documentation baseline has no application manifests, lockfiles, or runnable application test commands. The proposed CI and Doc workflows validate only the documentation checker and repository secret scan. Application release gates are not yet in place.

## Planned components

| Component | Planned stack | Exact versions and commands |
|---|---|---|
| Web | Next.js, TypeScript, Tailwind CSS, TanStack Query, Zustand | Not selected/verified |
| API | Node.js, NestJS, TypeScript | Not selected/verified |
| Mobile | React Native, Expo, TypeScript | Not selected/verified |
| Data/services | PostgreSQL, Redis, S3-compatible storage, OpenSearch | No migrations/service config |

## Required before the first normal merge

- Select and pin supported runtimes, package manager, dependencies, and lockfiles.
- Add executable install, format, lint, unit, integration, build, and applicable E2E commands for each repository part.
- Define supported browser/iOS/Android/device matrices and measurable web accessibility/mobile startup budgets.
- Configure and verify CI, Doc, required security/dependency/static-analysis checks, and any applicable mobile build and deploy workflows.
- Record which standard controls apply and evidence for each; document a reason for every true N/A.
- Assign Technical and Backup Owners in `docs/context.md`; confirm privacy/security owners and approved deployment identity.

No commands or tool versions are invented here. Populate this file from actual manifests and successful clean-checkout runs before CI or release gates are claimed.

