# AspirIQ Deployment Guide

**Status: no deployment target exists, and deployment is not authorised.** This guide records what can be built and released today, the agreed target process, and the decisions that must be made before the first staging deployment. Do not deploy to any shared or internet-facing environment, onboard real users or process real data until the blockers below are closed ([`docs/context.md`](docs/context.md#owners-and-obligations)).

## 1. What can be produced today

| Artifact | How | Use |
|---|---|---|
| API container image | `docker build apps/api` (multi-stage, `node:24.16.0-alpine` pinned by digest, runs as `node`, contains `dist/` and `migrations/`) | Local Compose only |
| Web production build | `npm run build` in `apps/web` | Verification only; no hosting |
| Android preview APK | GitHub Actions **Build Android preview APK** (manual) or `apps/mobile/scripts/build-preview-apk.ps1` | Internal device testing; debug-signed, artifact kept 7 days |
| Database schema | `npm run db:migrate` (node-pg-migrate, forward-only) | Any PostgreSQL 17 |

## 2. Blockers before the first staging deployment

| Blocker | Backlog |
|---|---|
| Hosting provider, region and managed services selected (ADR) | E0-5 |
| Technical Owner access verified and distinct Backup Owner assigned | E0-1 |
| Secret store, TLS certificates and DNS | OPS-1 |
| Separate migration role and least-privilege runtime role | AZ-3 |
| Deploy workflow (`.github/workflows/deploy.yml`) with health and smoke checks | OPS-1 |
| Backup and point-in-time recovery configured and a restore drill recorded | OPS-1 |
| Production authentication policy approved (until then the API refuses `NODE_ENV=production` with `AUTH_ENABLED=true`) | E0-4 |

## 3. Target release process

Agreed in [`docs/06-offline-and-operations.md` §29](docs/06-offline-and-operations.md#29-production-deployment-architecture) and [`docs/pipeline/workflows.md`](docs/pipeline/workflows.md):

1. CI passes on the PR, and the PR is reviewed and merged to `main`.
2. Build once: one immutable image per service, identified by digest (with an SBOM where required).
3. Deploy that digest to **staging** and run migrations with the migration role. Migrations must be backward-compatible (expand first, contract later).
4. Check health (`/api/v1/health/ready`), run synthetic journeys and watch metrics.
5. Promote the **same digest** to **production** manually, after independent approval. The approver is `prahaat` per pipeline settings, and a distinct second approver is required by the standard.
6. Rollback means redeploying the previous digest, which is possible only while the schema remains compatible. Destructive migrations wait until no running version depends on the old schema.

No automatic production deployment is permitted.

## 4. Environments (target)

| Environment | Purpose | Data | State |
|---|---|---|---|
| Local | Development | Synthetic only | Available (Compose) |
| CI | Automated checks | Disposable `aspiriq_test_*` databases | Available |
| Staging | Pre-release verification | Synthetic or anonymised only | Not created |
| Production | Real users | Real data, after legal approval | Not created |

Environments must use separate accounts or networks, keys and data, and data services must sit on private subnets.

The API refuses to start when a setting is invalid (`PORT`, `DATABASE_URL`, `DATABASE_POOL_MAX`, `NODE_ENV`, `AUTH_ENABLED`; rules in [`SETUP_GUIDE.md`](SETUP_GUIDE.md)). Size `DATABASE_POOL_MAX` per instance so that instances × pool size stays below the database connection limit.

## 5. Mobile release (target)

Release signing, AAB (Play) and IPA/XCArchive (App Store) workflows are marked "Not Applicable for now" in [`docs/pipeline/workflows.md`](docs/pipeline/workflows.md). They become required when store distribution is planned.

## 6. Keeping this guide current

Update this guide in any PR that changes the Dockerfile, Compose, workflows, environment variables or migration process, and in the PR that introduces the first deploy target.
