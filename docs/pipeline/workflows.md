# CI/CD Workflow Registry

**Status:** Not configured. `main` has an empty bootstrap commit; the design documentation and brand assets are being proposed in a PR. No application source, manifests, or executable test commands are present. The attached `pkbds-cicd-pipeline-setup` skill has been used for intake and settings inspection; no pipeline workflow or deployment has been created. Repository variables/secrets and self-hosted runners are configured.

**User-confirmed pipeline choices:** GitHub Actions on GitHub; secret scan enabled; GitHub-hosted machines first; route order and class places should be GitHub repository variables; `aspiriq` label prefix; production approver `prahaat`; run-order gate, bundling, and machine care requested; web/APK builds disabled until commands exist; no deploy target yet; staging and production desired; one-time hosted deploy permission was granted but has no effect without a deploy target. The user confirmed the updated `pc1` runner mapping and that unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing machine-care variables do not block a PR; no changes to those settings are requested for PR setup.

| Canonical workflow | Expected GitHub Actions file | Status | Reason / required next action |
|---|---|---|---|
| CI | `.github/workflows/ci.yml` | Blocked / not configured | Empty repository; manifests and unit-test commands are not present. Secret scan was requested; dependency/license scan and SAST are also required before release. |
| Doc | `.github/workflows/doc.yml` | Blocked / not configured | Required by Engineering Standard; the attached skill does not generate this workflow. |
| Build APK | `.github/workflows/build-apk.yml` | Not Applicable for now | No Android project or APK command exists. |
| Build AAB | `.github/workflows/build-aab.yml` | Not Applicable for now | No Android project or AAB command exists; required when Play-distributed Android source exists. |
| Build IPA | `.github/workflows/build-ipa.yml` | Not Applicable for now | No iOS project or signed IPA command exists; required when device-test distribution exists. |
| Build XCArchive | `.github/workflows/build-xcarchive.yml` | Not Applicable for now | No iOS project or archive/signing command exists; required for App Store Connect distribution. |
| Deploy | `.github/workflows/deploy.yml` | Not Applicable for now | No deployment target or command was supplied. Production must remain manual and approval-gated. |

The attached skill additionally treats `.github/workflows/build-web.yml` and `.github/workflows/route.yml` as mandatory governance workflows. Their status is **blocked/not generated** until a branch, source parts, and commands exist. An optional preview workflow remains off.

## GitHub settings and runner verification

**Checked:** 2026-12-04. Values below are a point-in-time operational check and must be revalidated before generating workflows.

- Repository variables found: `ROUTE_ORDER`, `ROUTE_PLACES_CHECK`, `ROUTE_PLACES_CONTAINER`, `ROUTE_PLACES_DATABASE`, `POOL_LABEL`, `PLACE_TAGS`, `DEPLOY_LABEL`, `GATE_PLACES`, `GATE_LABEL`, and `BUNDLE_PLACES`. `ROUTE_PLACES_DEPLOY` was not present in the current variable listing; an earlier snapshot reported it, so its current route is unconfirmed.
- Secret name found: `RUNNERS_READ_TOKEN`; its value was not read.
- Two self-hosted runners were online: Windows runner `don-pc-aspiriq` with labels including `aspiriq-pc1`, and WSL/Linux runner `don-pc-wsl-aspiriq` with labels including `aspiriq-pc1wsl`.
- `PLACE_TAGS` maps `pc1` to `aspiriq-pc1`; the online Windows runner now has that label, so the previously observed `pc1` mapping mismatch is resolved. `pc1wsl` also matches an online runner; `server1` and `pc2wsl` do not match any currently online runner.
- The configured gate label `aspiriq-gate` and deploy label `aspiriq-deploy` are not present on either online runner. The user confirmed these unmatched routes/labels do not block PR setup; they are not being changed for this PR-focused setup.
- The user said not to address the previously reported deployment route for the PR setup. No deployment target or deploy workflow is being configured, so deployment routing is outside the current scope.
- `CARE_PLACES` and `PLACE_LOCK` were not found. The user confirmed these are not blockers for CI or PR; no changes are requested for this setup.

The pipeline skill's expected workflow files (`ci.yml`, `build-web.yml`, `build-apk.yml`, `deploy.yml`, `route.yml`) and capability report remain ungenerated until project manifests and actual commands are available. The skill does not implement the standards-required `Doc`, `Build AAB`, `Build IPA`, or `Build XCArchive` workflows; this gap must be resolved before claiming full standards compliance or promoting a mobile release. Workflow owners, triggers, runner classes, status-check names, artifact retention, and approvals remain unassigned/unverified; Technical Owner assignment is required.

## Unresolved setup inputs

- Add application source, manifests, and actual commands before configuring application build/test workflows.
- Add actual part folders, manifests, lockfiles, and unit-test commands. PostgreSQL is planned, but no migration/test commands exist.
- Supply actual build/test commands and output paths after project manifests exist. The `pc1` label mapping is now aligned with the online Windows runner.
- Unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing `CARE_PLACES`/`PLACE_LOCK` are user-confirmed not to block PR setup; leave them unchanged for this scope. No deploy job or target is being added.
- Define cleanup patterns/temp rules after actual test commands exist. Define bundle classes after multiple real test jobs exist.
- Add deployment command/target and health/smoke details before generating a deploy target.
- The given one-time hosted-deploy approval cannot be used without a target and does not authorize production deployment.

