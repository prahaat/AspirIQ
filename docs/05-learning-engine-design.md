# Learning and Intelligence Engine Design

**Deliverables:** 20–24. **Status:** Proposed; formulas and thresholds are examples pending approval and validation. An experimental pure scorer exists for unofficial standalone single-choice practice; it is not connected to the app or authoritative results. Server scoring, prediction, AI providers, and automated moderation are not implemented. [API contracts](api/v1.md), [domain events](api/events.md), and the [data design](02-system-architecture-and-data.md) remain authoritative.

## 20. Analytics design

### Inputs and processing

`AttemptScored` is emitted transactionally with the source result and an outbox event. Its exact versioned schema and owner must be approved before use. A consumer resolves the authorized source snapshot, deduplicates by event ID, records its processing watermark and applies results once per attempt/scoring version. Recalculation or correction replaces the prior contribution rather than double-counting it; out-of-order events are version-checked. Rebuild projections from authoritative snapshots when schemas or model versions change.

| Measure | Numerator / denominator and grouping | Edge cases |
|---|---|---|
| Score | Sum of earned marks and negative marks using each test's scoring version; report as raw and, for comparisons, percentage of attainable marks | Do not compare raw scores across different totals without normalization |
| Accuracy | Correct responses / answered responses × 100 | Zero answered → unavailable; skip is not incorrect; partial-credit types need a published correctness rule |
| Completion | Answered / delivered questions × 100 | Zero delivered → unavailable; retain explicit skips |
| Time | Sum of server-accepted question/attempt durations / included observations | Suspended/offline clock handling is policy-defined; exclude invalid timings and disclose exclusions |
| Coverage | Distinct attempted eligible curriculum nodes / eligible published nodes | Freeze eligible catalog version and denominator; distinguish coverage from mastery |
| Trend | Bucket aggregates by exam and user-selected day/week/month, with per-bucket counts and UTC boundaries | Partial current period labeled; empty buckets are missing, not zero |
| PYQ | Same metrics filtered by licensed paper/year and node mapping | A question with multiple paper associations must not multiply one attempt in a combined total |

Outputs include exam/version, range, timezone used for bucket boundaries, filters, sample count, metric definitions/version and `computedAt`. One question may map to multiple nodes: report it in each node breakdown but never sum overlapping node buckets to infer totals. Monthly/weekly/yearly reports are generated from these same definitions. Student reports are owner-scoped; aggregate admin views need authorization, minimum-cohort policy and privacy review. Dashboards must mark pending, stale, insufficient and unavailable distinctly.

## 21. AI tutor design

Flow: authorize owner and review policy → resolve approved question/explanation version → assemble only approved fields → apply provider-independent safety and quota policy → send to selected provider adapter with timeout → validate bounded structured output → safely render labeled content → record minimal audit metadata. Scoring and official explanations do not depend on this flow.

Provider interface: `explain(context, policy) -> { explanation, correctReasoning, wrongOptionAnalysis[], keyConcepts[], citations[], providerModel, promptVersion }` or an explicit timeout/quota/unavailable/invalid-output failure. Output schema and supported question types must be versioned. Citations are restricted to approved provided references; unverified links or invented citations are not displayed as authoritative. Keep provider-specific transport, authentication and rate limits in adapters, not domain logic. No tool execution, client credentials, authorization decisions, score writes or content publishing are granted to the model.

Before enabling any provider, the required ADR must approve provider/model, residency, retention/training terms, allowed fields, legal basis, consent, request-size, timeout, retries, cost and abuse limits. Do not send personal data before approval. Prompt/response storage defaults to no persistent raw text unless specifically approved; logs contain status, model/prompt versions, latency and correlation ID, not raw answers or keys. Quota errors and provider failures return an actionable state and never fabricate an explanation.

Evaluation release gates: approved representative question-type/difficulty set with authoritative references, correctness and wrong-option reasoning review, prompt-injection/unsafe-output tests, schema/citation validation, privacy/retention review, latency and cost budgets, and rollback to the last approved model/prompt. Numerical pass thresholds and named owners remain launch blockers.

## 22. Readiness predictor design

Readiness is a versioned **practice indicator**, not an official prediction. Inputs: accuracy, consistency across independent sessions, subject coverage, time management, improvement trend, and difficulty mastery. Each feature has a declared window, denominator, missingness and evidence count; do not infer missing values as zero or reuse an offline unscored attempt as evidence. Feature definitions, weights and minimum sample size must be approved and validated before the score is enabled.

Proposed computation after evidence sufficiency: normalize each approved feature to [0,1], calculate `round(100 × sum(weight_i × feature_i))` with non-negative weights summing to one, clamp to 0–100, and record feature versions and model configuration. No sample weights or thresholds are presented as approved. Categories, using the integer score: 0–30 Beginner, 31–50 Developing, 51–70 Moderate, 71–85 Exam Ready, 86–100 Highly Competitive. Category names are UX labels, not guarantees of admission or exam outcome.

Prediction of marks and percentile requires an independently approved, representative, appropriately licensed cohort and calibration/evaluation methodology. Store model/dataset lineage, prediction interval, validity window and known limitations; suppress percentile entirely when no defensible cohort exists. Show insufficient evidence or stale model state instead of fabricated scores or predictions. Drift, subgroup performance, calibration, coverage, uncertainty and rollback are assessed on a held-out dataset before release and monitored after it; targets and review cadence require Data Science and Product approval.

## 23. Adaptive and non-repeat test generation

1. Authorize the student and entitlement; load immutable exam/template/policy versions and supported question capabilities. The template supplies question count, duration, per-section bounds, marks, allowed difficulty distribution, PYQ filters and any documented relaxation order.
2. Build candidate sets from published, licensed, compatible question versions in the requested exam/taxonomy/year. Exclude duplicates and unavailable/retired content. Bind eligibility and exposure history to the requesting user.
3. Apply selected mode: **strict non-repeat** excludes all previously exposed stable question identities; **wrong-only** includes only eligible previously incorrect identities, with the latest applicable outcome determining membership; **revision** uses unseen and weak/incorrect evidence while avoiding mastered correct items unless an approved revision policy explicitly permits them. Version changes of the same stable identity are not treated as unseen.
4. Fixed difficulty honors the configured distribution. Adaptive difficulty and section allocations use observed accuracy, speed, topic/subject mastery, coverage and difficulty handling; sparse or missing evidence uses the published baseline rather than inventing performance. Weights, threshold, freshness and tie-breaking are policy data, not exam-specific branches.
5. Allocate under the configured section/difficulty constraints, rank within eligible candidates by the versioned policy, choose without replacement and persist ordered item versions, marks, algorithm/policy version, evidence watermark, selection rationale and random seed if randomness is used. Generate and persist the snapshot atomically under an idempotency key.
6. If the requested counts or hard constraints cannot be met, return a structured shortage with available/required counts; do not silently repeat or relax. Only a separately configured, disclosed and user-accepted alternative may generate a different test.

Acceptance cases: same inputs/seed yield the same selection; cross-user history never influences candidates; a changed question version still counts as exposure; no duplicates; policy constraints and PYQ provenance hold; missing evidence uses baseline; concurrency/idempotency produces one snapshot; shortfall fails explicitly.

## 24. Question quality analytics

Per immutable question version and explicit window, calculate delivered/attempt counts, correct, incorrect and skip counts/rates, mean/median response time, and reports. The denominator for correct/incorrect/skip rates is delivered items; disclose missing/invalid timing separately. Multiple revisions do not multiply a single attempt. Classification such as too easy, too hard or ambiguous requires configurable approved minimum sample and thresholds; absent evidence gives `insufficient data`, not a score.

Health score is unavailable until a reviewed formula and evidence thresholds exist. Duplicate candidates use exam/language-scoped similarity over licensed content as a review aid, not proof of duplication. AI suggestions are labeled, versioned and subordinate to metrics and human judgment; they never change lifecycle, difficulty or answer keys. The admin view shows counts, window, denominators, confidence/limitations and version history. A scoped reviewer decides review/reclassification/retirement with audit reason and required approval; prior snapshots and attempts remain immutable.

**Unresolved blockers:** licensed PYQ corpus, adaptive weights and mastery rules, readiness sample and model calibration, quality thresholds, AI provider/data-processing ADR, and designated Product/Data Science/Content/Security owners. These requirements remain release-critical where marked in the source product specification.
