# Feature Index

Status is **proposed** until source code, owners, executable tests, and requirement acceptance are approved.

**As built (2026-12-11):** code does not yet use the planned `features/` folders. Identity lives in `apps/api/src/identity/`, question drafts in `apps/api/src/questions/`, shared mechanisms in `apps/api/src/platform/`; web practice in `apps/web/src/app/practice/`; mobile in `apps/mobile/src/{practice,storage,importing}/`. No `feature.md` files exist yet. Whether to move the code or amend the layout is backlog item TD-1. Current feature status: [`docs/takeover/04-feature-inventory.md`](takeover/04-feature-inventory.md).

| Requirement | Feature | Planned folder | Contract/design | Test evidence |
|---|---|---|---|---|
| REQ-001 | Identity and sessions | `apps/api/src/features/identity/` | [API v1](api/v1.md), [system design](02-system-architecture-and-data.md) | [Test map](testing/test-map.md) |
| REQ-002 | Exam and question content | `apps/api/src/features/exam-catalog/`, `question-bank/` | [system design](02-system-architecture-and-data.md), [API v1](api/v1.md) | [Test map](testing/test-map.md) |
| REQ-003 | Test delivery and scoring | `apps/api/src/features/test-delivery/`, `attempts/` | [system design](02-system-architecture-and-data.md), [API v1](api/v1.md) | [Test map](testing/test-map.md) |
| REQ-004 | PYQ and adaptive practice | `apps/api/src/features/test-delivery/` | [system design](02-system-architecture-and-data.md) | [Test map](testing/test-map.md) |
| REQ-005 | Analytics and readiness | `apps/api/src/features/analytics/` | [system design](02-system-architecture-and-data.md), [API v1](api/v1.md) | [Test map](testing/test-map.md) |
| REQ-006 | AI tutor and offline sync | `apps/api/src/features/tutor/`, `offline-sync/`; `apps/mobile/src/features/` | [API v1](api/v1.md), [system design](02-system-architecture-and-data.md) | [Test map](testing/test-map.md) |
| REQ-007 | Learning tools and question quality | `apps/api/src/features/learning-tools/`, `question-quality/` | [system design](02-system-architecture-and-data.md), [API v1](api/v1.md) | [Test map](testing/test-map.md) |
| REQ-008 | Security, authorization and audit | `apps/api/src/features/identity/`, `admin-audit/` | [API v1](api/v1.md), [system design](02-system-architecture-and-data.md) | [Test map](testing/test-map.md) |
| REQ-009 | Platform quality and operations | `apps/api/src/platform/`, `apps/web/`, `apps/mobile/` | [requirements](01-product-and-requirements.md), [pipeline status](pipeline/workflows.md) | [Test map](testing/test-map.md) |
| REQ-010 | Extensibility backlog | Future feature modules | [system design](02-system-architecture-and-data.md) | Not in current release |

Each implemented feature must have a local `feature.md` linking its REQ, public contract, flow, rules, data/UI roles, and tests.

