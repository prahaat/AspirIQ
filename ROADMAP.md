# AspirIQ Roadmap

**Live document.** The authoritative iteration list is [`docs/01-product-and-requirements.md` §1.6](docs/01-product-and-requirements.md#16-prioritized-delivery-backlog); detailed items and estimates are in [`BACKLOG.md`](BACKLOG.md). Last updated 2026-12-11.

Dates are not committed. Estimates are in engineer-days for one engineer and exclude time spent waiting on decisions.

## Now: finish the foundation (Iteration 0)

| Track | Items | Estimate | Exit criteria |
|---|---|---|---|
| Decisions (people) | E0-1 … E0-5: owners, jurisdiction and consent, content licensing, auth policy, hosting | Calendar-bound | Recorded in `docs/context.md`, `docs/privacy.md` and ADRs |
| Platform hardening | TD-1 … TD-4, TD-6, TD-7, CI-3, OBS-1, OBS-3 | ~9 d | Services wired into DI, config validated, docs corrected, branch protection on |

## Next: Iteration 1, MVP Alpha (first end-to-end journey)

| Track | Items | Estimate |
|---|---|---|
| Identity | ID-1 register/verify, ID-2 sign-in, ID-3 sessions, ID-4 reset | ~14.5 d |
| Authorization and audit | AZ-1 audit (done for development, #56, merged), AZ-2 grants, AZ-3 RLS and roles | ~7 d |
| Content | CT-1 exam config (done for development, #55, merged), CT-2 draft API (done for development, #57, merged), CT-3 review/publish (done for development, #59, merged), CT-4 admin UI | ~16 d |
| Test delivery | TS-1 generate (done for development, #60, merged), TS-2 attempts (done for development, #61, merged, placeholder timing rules), TS-3 scoring/results (done for development, #62, placeholder rounding and review rules), TS-4 web integration, TS-5 E2E | ~20 d |

**Milestone M1:** a student signs up, takes a published single-choice NEET mock test, and sees a saved, server-scored result. An admin authors, reviews and publishes the questions. Real-user launch additionally needs E0 complete and licensed content.

## Then: Iterations 2–3 (completes the first public release)

Timer and palette persisted server-side, bookmarks, three more question types, subject/topic analysis, imports, PYQs, revision modes, review with notes, accessibility checks, load test, staging, backup drill, and mobile restructuring with auth (about 44 d). Acceptance criteria must be written for topic analysis, revision modes and notes first.

**Milestone M2: first public release (v1.0)**, subject to the launch gates in REQ-009 and the E0 decisions.

## Later (Iterations 4–9)

| Iteration | Theme |
|---|---|
| 4 | Trends, weak areas, basic readiness |
| 5 | AI tutor (post-test coaching) |
| 6 | Adaptive and non-repeat tests |
| 7 | Offline packs and synchronisation |
| 8 | Question-quality analytics |
| 9 | Leaderboards, gamification, reminders |

## Future (Iterations 10–15)

Forum and doubt resolution, parent and mentor dashboards, institute portal, multi-tenant schools, spaced repetition, AI study planner.

## Progress

| Iteration | Status |
|---|---|
| 0 Foundation | In progress |
| 1 MVP Alpha | In progress (internal building blocks and previews only) |
| 2 MVP Beta | Prototype preview only |
| 3 v1.0 | Prototype preview only |
| 4–15 | Not started (7 has a standalone mobile prototype) |
