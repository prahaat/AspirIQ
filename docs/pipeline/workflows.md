# CI/CD Workflow Registry

**Status:** Variable-driven routing, an optional run-order gate, self-hosted CI bundles, and web foundation checks are configured. Hosted and self-hosted execution must be verified before claiming readiness.

**User-confirmed pipeline choices:** GitHub Actions on GitHub; secret scan enabled; GitHub-hosted machines first; route order and class places should be GitHub repository variables; `aspiriq` label prefix; production approver `prahaat`; run-order gate, bundling, and machine care requested; web foundation checks now run lint/type-check/build, while APK builds remain scoped to mobile changes; no deploy target yet; staging and production desired; one-time hosted deploy permission was granted but has no effect without a deploy target. The user confirmed the updated `pc1` runner mapping and that unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing machine-care variables do not block a PR; no changes to those settings are requested for PR setup.

| Canonical workflow | Expected GitHub Actions file | Status | Reason / required next action |
|---|---|---|---|
| CI | `.github/workflows/ci.yml` | Web checks added; execution must be verified | PR, `main` push and manual; `CI result` requires API, mobile, web lint/type-check/build, PostgreSQL migration/integration, documentation-checker and secret-scan checks. License scan, SAST and changed-line coverage remain unconfigured. |
| Doc | `.github/workflows/doc.yml` | Routing change proposed; execution must be verified | PR, `main` push and manual; checks tracked Markdown files for relative inline links. |
| Build APK | `.github/workflows/build-apk.yml` | Routing change proposed; execution must be verified | Automatic PR and `main` runs are limited to mobile app or APK/routing workflow changes; manual runs are available on any branch. Generates Android from Expo and uploads a bundled, debug-signed APK for seven days. Internal device testing only; no release signing or production distribution. |
| Route jobs | `.github/workflows/route.yml` | Proposed reusable workflow | Probes GitHub-hosted availability, then selects online runners for each class using repository variables and `RUNNERS_READ_TOKEN`. |
| Run-order gate | `.github/workflows/gate.yml` | Proposed reusable workflow; no gate runner currently available | When a separate labeled gate runner is online and work uses self-hosted runners, newer runs wait for older active runs. Otherwise the gate is skipped. |
| Build AAB | `.github/workflows/build-aab.yml` | Not Applicable for now | No Android project or AAB command exists; required when Play-distributed Android source exists. |
| Build IPA | `.github/workflows/build-ipa.yml` | Not Applicable for now | No iOS project or signed IPA command exists; required when device-test distribution exists. |
| Build XCArchive | `.github/workflows/build-xcarchive.yml` | Not Applicable for now | No iOS project or archive/signing command exists; required for App Store Connect distribution. |
| Deploy | `.github/workflows/deploy.yml` | Not Applicable for now | No deployment target or command was supplied. Production must remain manual and approval-gated. |

Routing follows `ROUTE_ORDER`, each `ROUTE_PLACES_*` allowlist, `PLACE_TAGS`, and `POOL_LABEL`: it picks the first idle online runner, or queues on the first online runner when none is idle. Android uses `ROUTE_PLACES_ANDROID` when set and otherwise the check allowlist. Database runners must be Linux with Docker. Self-hosted Android runners must have a usable Android SDK, and Windows builds also need permission to create the short scratch directory on the workspace drive. The router and result jobs need an online Linux pool runner if the hosted probe fails.

The probe can trigger fallback only if GitHub marks it failed; a job that remains queued indefinitely cannot trigger fallback until GitHub completes it. The user chose the reference setup for fork PRs: GitHub normally withholds `RUNNERS_READ_TOKEN` from fork workflows, so routing fails explicitly instead of guessing. The user accepted that self-hosted runners may execute external PR code when routing selects them; these machines must be isolated accordingly. Do not enable secret sharing with forks to work around this limitation.

`GATE_PLACES` and `GATE_LABEL` select a separate Linux gate runner without the pool label. If no eligible runner is online, the gate is skipped with a warning; the user will provision it later. If an active gate cannot read GitHub or times out, it fails rather than silently bypassing ordering. A gate label shared with a registered pool runner is rejected to avoid deadlock.

`BUNDLE_PLACES` groups check and database tasks routed to the same eligible Linux place into one job; Windows checks remain separate. The bundle runs all its selected tasks even if one fails and reports failure afterward. The skill's optional machine-care and machine-lock components are not yet configured; cleanup rules and safe process patterns remain undefined. For a manual CI routing smoke test, set the `route_order` input to a comma-separated order; it cannot add a place outside the existing class allowlists.

The Doc checker validates relative inline links and image paths, including URL-encoded paths, in tracked Markdown outside fenced code blocks. It does not validate anchors, reference-style links, external URLs, Markdown rendering, or generated documentation. Errors are printed in the job log; there is no generated documentation artifact to retain. Both workflows run on all PRs and `main` pushes, including docs-only changes, so their checks are not stranded by path filters. Workflows request read-only contents permission and checkout does not persist credentials. The API checks cover only the foundation; `CI result` is not evidence that product or release gates passed. Required-check and branch-protection settings are not configured by this PR.

The secret scan checks the history reachable from the checkout's `HEAD`. The two entries in `.gitleaksignore` are exact fingerprints for example idempotency UUIDs in the original API documentation commit, not credentials; they do not suppress a whole file or rule.

## GitHub settings and runner verification

**Checked:** 2026-12-04. Values below are a point-in-time operational check and must be revalidated before generating workflows.

- Repository variables found: `ROUTE_ORDER`, `ROUTE_PLACES_CHECK`, `ROUTE_PLACES_CONTAINER`, `ROUTE_PLACES_DATABASE`, `POOL_LABEL`, `PLACE_TAGS`, `DEPLOY_LABEL`, `GATE_PLACES`, `GATE_LABEL`, and `BUNDLE_PLACES`. `ROUTE_PLACES_DEPLOY` was not present in the current variable listing; an earlier snapshot reported it, so its current route is unconfirmed.
- Secret name found: `RUNNERS_READ_TOKEN`; its value was not read.
- Two self-hosted runners were online: Windows runner `don-pc-aspiriq` with labels including `aspiriq-pc1`, and WSL/Linux runner `don-pc-wsl-aspiriq` with labels including `aspiriq-pc1wsl`.
- `PLACE_TAGS` maps `pc1` to `aspiriq-pc1`; the online Windows runner now has that label, so the previously observed `pc1` mapping mismatch is resolved. `pc1wsl` also matches an online runner; `server1` and `pc2wsl` do not match any currently online runner.
- The configured gate label `aspiriq-gate` and deploy label `aspiriq-deploy` are not present on either online runner. The user confirmed these unmatched routes/labels do not block PR setup; they are not being changed for this PR-focused setup.
- The user said not to address the previously reported deployment route for the PR setup. No deployment target or deploy workflow is being configured, so deployment routing is outside the current scope.
- `CARE_PLACES` and `PLACE_LOCK` were not found. The user confirmed these are not blockers for CI or PR; no changes are requested for this setup.

Deployment jobs and machine care are not part of this change. The standards-required mobile workflows become applicable when the corresponding source and release targets exist. Workflow ownership, branch protection, runner provisioning evidence, and independent approvals remain unverified; a distinct Backup Owner remains unassigned. PR Provenance and its required status are also not configured.

## Unresolved setup inputs

- The initial API has a manifest, lockfile, build, test and PostgreSQL migration/integration commands. The mobile preview has a manifest, lockfile, lint, typecheck and Android bundle command; product tests and native release gates are not implemented. Database role separation, RLS and production provisioning are not yet implemented.
- Add license scanning, SAST and changed-source-line coverage for applicable code. The `pc1` label mapping is aligned with the online Windows runner.
- Unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing `CARE_PLACES`/`PLACE_LOCK` are user-confirmed not to block PR setup; leave them unchanged for this scope. No deploy job or target is being added.
- Define cleanup patterns and temp rules before enabling machine care or machine locks.
- Add deployment command/target and health/smoke details before generating a deploy target.
- The given one-time hosted-deploy approval cannot be used without a target and does not authorize production deployment.

