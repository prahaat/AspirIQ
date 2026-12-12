# Feature Index

Status is **proposed** until source code, owners, executable tests, and requirement acceptance are approved.

**As built (2026-12-12):** the API follows [ADR 0005](decisions/0005-feature-folder-layout.md). Identity is in [`apps/api/src/features/identity/`](../apps/api/src/features/identity/feature.md) and question drafts in [`apps/api/src/features/question-bank/`](../apps/api/src/features/question-bank/feature.md), each with a `feature.md`; shared mechanisms are in `apps/api/src/platform/`. The planned folders for other features do not exist yet. Web practice is in `apps/web/src/app/practice/`, and mobile is in `apps/mobile/src/{practice,storage,importing}/`. Current feature status: [`docs/takeover/04-feature-inventory.md`](takeover/04-feature-inventory.md).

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

