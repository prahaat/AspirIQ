# Engineering Standard Adoption

AspirIQ adopts the PKB Digital Solutions Engineering Standard 1.6 and Architecture Handbook 1.6 at commit [`2a1fe94b3d116a482f2fc835d2f2c149db7d2f66`](https://github.com/prahaat/pkb-digital-solutions-engineering-standards/tree/2a1fe94b3d116a482f2fc835d2f2c149db7d2f66).

The standard is authoritative where this design package conflicts with it. Its requirements, API, database, security/privacy, mobile, CI/CD, and documentation controls apply when their triggers exist. The adopted baseline requires:

- Stable `REQ-###` identifiers, Given/When/Then acceptance criteria, named owners for open questions, and a critical-journey test map.
- Design notes and ascending four-digit ADRs for hard-to-reverse decisions.
- Feature-local contract/flow/rules/data/UI/tests with inward dependencies and small public module surfaces.
- API contracts under `docs/api/`, one error envelope, bounded/idempotent operations, exact owner/scope authorization, and contract/negative tests.
- Versioned migrations, explicit transaction boundaries, privacy inventory, and RLS verification using a non-owner runtime role.
- A `STACK.md`, named Technical and Backup Owners in `docs/context.md`, and project workflow/test documentation before feature merges.
- Seven canonical CI/CD workflow names in `docs/pipeline/workflows.md`; applicability and N/A decisions must be explicit and evidenced.

The repository now has API, web and mobile code with verified build, lint and test commands (see `TESTING_GUIDE.md`), but control-by-control evidence has not been recorded, and owner assignments, privacy duties and release gates are unresolved. Do not treat this adoption note as proof that any control has been implemented or passed.

