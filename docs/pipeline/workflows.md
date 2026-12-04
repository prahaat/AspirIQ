# CI/CD Workflow Registry

**Status:** Initial CI and Doc workflows are proposed in the design baseline PR, not yet merged or verified on `main`. No application source, manifests, or executable application test commands are present. Repository variables/secrets and self-hosted runners are configured, but the initial workflows run on GitHub-hosted runners.

**User-confirmed pipeline choices:** GitHub Actions on GitHub; secret scan enabled; GitHub-hosted machines first; route order and class places should be GitHub repository variables; `aspiriq` label prefix; production approver `prahaat`; run-order gate, bundling, and machine care requested; web/APK builds disabled until commands exist; no deploy target yet; staging and production desired; one-time hosted deploy permission was granted but has no effect without a deploy target. The user confirmed the updated `pc1` runner mapping and that unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing machine-care variables do not block a PR; no changes to those settings are requested for PR setup.

| Canonical workflow | Expected GitHub Actions file | Status | Reason / required next action |
|---|---|---|---|
| CI | `.github/workflows/ci.yml` | Proposed; [PR smoke run passed](https://github.com/prahaat/AspirIQ/actions/runs/47374864053) | PR, `main` push and manual; `CI result` requires documentation-checker unit tests and a pinned Gitleaks history scan. Application tests, build, dependency/license scan and SAST remain unconfigured. |
| Doc | `.github/workflows/doc.yml` | Proposed; [PR smoke run passed](https://github.com/prahaat/AspirIQ/actions/runs/47374864146) | PR, `main` push and manual; checks tracked Markdown files for relative inline links. |
| Build APK | `.github/workflows/build-apk.yml` | Not Applicable for now | No Android project or APK command exists. |
| Build AAB | `.github/workflows/build-aab.yml` | Not Applicable for now | No Android project or AAB command exists; required when Play-distributed Android source exists. |
| Build IPA | `.github/workflows/build-ipa.yml` | Not Applicable for now | No iOS project or signed IPA command exists; required when device-test distribution exists. |
| Build XCArchive | `.github/workflows/build-xcarchive.yml` | Not Applicable for now | No iOS project or archive/signing command exists; required for App Store Connect distribution. |
| Deploy | `.github/workflows/deploy.yml` | Not Applicable for now | No deployment target or command was supplied. Production must remain manual and approval-gated. |

The attached skill's routing, gate, bundle, and machine-care components are not yet configured or verified. The initial CI uses the skill's pinned-secret-scan and PR/default-branch/manual trigger concepts, but deliberately uses GitHub-hosted runners only; no untrusted PR code or runner-read token is sent to self-hosted machines. The `Doc` workflow is added separately to meet the engineering standard's documentation-check requirement. The initial checks do not claim to implement the complete skill.

The Doc checker validates relative inline links and image paths, including URL-encoded paths, in tracked Markdown outside fenced code blocks. It does not validate anchors, reference-style links, external URLs, Markdown rendering, or generated documentation. Errors are printed in the job log; there is no generated documentation artifact to retain. Both workflows run on all PRs and `main` pushes, including docs-only changes, so their checks are not stranded by path filters. Workflows request read-only contents permission and checkout does not persist credentials. The repository has no application tests; `CI result` is not evidence that application quality or release gates passed. Required-check and branch-protection settings are not configured by this PR.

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

The skill's routing and optional gate/bundle/care functionality, along with build and deployment jobs, are not part of this bootstrap. The standards-required mobile workflows become applicable when the corresponding source and release targets exist. Workflow owners, branch protection, runner provisioning evidence, and approvals remain unassigned/unverified; Technical Owner assignment is required. PR Provenance and its required status are also not configured.

## Unresolved setup inputs

- Add application source, manifests, and actual commands before configuring application build/test workflows.
- Add actual part folders, manifests, lockfiles, and unit-test commands. PostgreSQL is planned, but no migration/test commands exist.
- Supply actual build/test commands and output paths after project manifests exist. The `pc1` label mapping is now aligned with the online Windows runner.
- Unmatched server/WSL routes, gate/deploy labels, the deploy route, and missing `CARE_PLACES`/`PLACE_LOCK` are user-confirmed not to block PR setup; leave them unchanged for this scope. No deploy job or target is being added.
- Define cleanup patterns/temp rules after actual test commands exist. Define bundle classes after multiple real test jobs exist.
- Add deployment command/target and health/smoke details before generating a deploy target.
- The given one-time hosted-deploy approval cannot be used without a target and does not authorize production deployment.

