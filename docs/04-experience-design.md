# Experience Design: Wireframes and Screen Specifications

**Deliverables:** 18–19. **Status:** Proposed design; a responsive web shell, preview-status route, and local synthetic single-choice practice demo are implemented, but there are no production workflows or final design approval. Requirements: [product](01-product-and-requirements.md), [API](api/v1.md), and [accessibility/operations](requirements/REQ-009-platform-quality-and-operations.md). The user-provided application and organization logos are in `artefacts`; usage rights and exact brand palette require approval.

## 18. UI wireframes

### Navigation and responsive layout

Web: persistent left navigation at wide widths; collapsible drawer on narrow widths. Mobile: bottom navigation for Home, Practice, Analytics, and Profile; test player hides global navigation behind an explicit exit confirmation. Admin uses a separate permission-filtered navigation: Dashboard, Exams, Questions, Imports, Quality, Users, Configuration, Audit. Visibility is convenience only; API scope checks remain authoritative.

```text
STUDENT HOME, wide                                  MOBILE
+---------+--------------------------------------+  +----------------------+
| AspirIQ | Hello, student        Exam: NEET [v] |  | AspirIQ      Profile |
| Home    | Readiness [insufficient / 0–100]     |  | Exam: NEET      [v] |
| Practice| Tests [n] Questions [n] Accuracy [%] |  | Readiness / status   |
| Results | Time [duration] Trend [chart/table]  |  | Tests  Accuracy      |
| Analytics| [Start mock] [Continue if active]   |  | [Start mock]         |
| Saved   | Subject | Chapter | PYQ | Wrong      |  | [Continue test]      |
| Profile | Recent tests / insights / sync state |  | Subject Chapter PYQ  |
+---------+--------------------------------------+  | Home Practice ...    |
                                                   +----------------------+

TEST PLAYER
+-------------------------------------------------------------+
| Test name | time remaining | saved/sync status | [Exit]     |
| Section [v] | Question 3 of 30 | [Flag for review]          |
| Question text and accessible media                          |
| ( ) Option A   ( ) Option B   ( ) Option C   ( ) Option D |
| [Clear]               [Previous] [Save & next] [Submit]    |
| Palette: 1 answered, 2 flagged, 3 current, 4 not visited   |
+-------------------------------------------------------------+

RESULT / REVIEW
+-------------------------------------------------------------+
| Score  [pending / unavailable when not scored]              |
| Positive | Negative | Accuracy | Time | Rank* | Percentile* |
| Subject / topic / chapter / difficulty [chart] [table]      |
| Strengths / risks / suggested practice                      |
| [Review questions] [Return home]                            |
| Review: response | correct answer | explanation | notes    |
+-------------------------------------------------------------+
*Only when an approved cohort and method exist; otherwise unavailable.

ADMIN QUESTION QUALITY
+-------------------------------------------------------------+
| Exam [v] Window [v] Subject [v] Evidence [v] [Apply]        |
| Question | attempts | correct/skip | avg time | reports     |
| Evidence window, health score/status and suggested action   |
| [Inspect version] [Assign review] [Export if permitted]     |
| Detail: distribution | reports | versions | audit trail     |
| [Recommend review] [Retire/publish only if authorized]      |
+-------------------------------------------------------------+
```

### Critical journeys

1. **Authentication:** identity choice → OTP/OAuth → verified session → exam selection. Invalid/expired challenge is described without account enumeration; recovery and accessibility controls remain available.
2. **Practice:** choose mode (full, subject, topic, chapter, PYQ, custom, adaptive) → scope/filter/difficulty → review count/duration/marking → generate. Explicit shortfall retains selections and offers the permitted alternatives, not silent repetition.
3. **Attempt:** question content → persisted save state → navigation/palette → submit confirmation with unanswered/flagged counts → pending scoring or result. Timer and pause behavior are determined by the published test policy, not the client.
4. **Review:** open only after server authorization → show user's answer, correct answer, explanation, reference, notes, report/bookmark and optional tutor. Tutor failure never removes the official explanation.
5. **Offline:** packs → download progress/license/expiry → offline player → encrypted journal → queued submission → sync receipt and conflict recovery. No authoritative offline score is assumed; see [offline design](06-offline-and-operations.md).
6. **Admin content:** list/filter → draft/import preview → row-level errors → correction → reviewer comparison → approval/publish, gated by role/scope and separation of duties.

## 19. Screen specifications

| Screen | Content/actions | Empty, loading, failure and authority |
|---|---|---|
| Sign-in/verification | Email/mobile, Google/Apple when enabled, OTP entry, resend and recovery | Generic failure; announce countdown/errors; server verifies identity and limits attempts |
| Exam selection | Published exams, search and selected exam | No catalog: explain availability; selection saved only after server confirmation |
| Dashboard | Selected exam; readiness; test count, questions solved, accuracy, time, improvement trend; quick actions; current attempt | Skeleton while loading; show insufficient evidence, stale `computedAt`, unavailable data, or retry; do not substitute zeros |
| Test builder | Mode, subject/topic/chapter, PYQ year, count, duration, negative marks and fixed/adaptive choice | Show policy restrictions, unavailable year and exact shortage; test creation is idempotent |
| Test player | Versioned prompt/media, type-specific response, timer, palette, flag, save, pause and submit | Distinguish saving, saved, offline queued, conflict and error; preserve input on retry; server enforces deadline |
| Results | Marks/negative marks, accuracy, time, subject/topic/chapter/difficulty breakdown, improvement and review | Show scoring pending/error; rank/percentile only with approved comparable cohort; chart has table alternative |
| Review | Own answer, authorized answer key, approved explanation, references, notes, report/bookmark, generated explanation | Expired/unauthorized review is blocked; generated text is labeled and cannot alter score |
| Analytics/readiness | Time filters; score/accuracy/time and subject/topic/chapter trends; evidence window, freshness, risk and recommendations | Show insufficient or stale evidence; uncertainty and calibration limitations accompany any prediction |
| Offline packs/sync | Size, device, entitlement, expiry, encryption state, download/delete and queued/conflict operations | No available packs, interrupted download, storage full, expired/revoked grant and recoverable sync failure have explicit actions |
| Quality/import/admin | Scoped filters, health evidence, row validation, version diff and approval history | Low sample marked insufficient; forbidden actions hidden/disabled and rejected by API; never auto-publish AI proposals |
| Settings/profile | Profile, exam, sessions, notifications, theme, privacy and logout | Revoke only the selected authorized session; permission and opt-out states are explicit |

### Interaction, visual and accessibility rules

- Mobile-first single column; expand dashboard to cards and player to content plus palette when space permits. Minimum target size, typography, supported breakpoints and device matrix require design approval and usability verification.
- Support light/dark color tokens with equivalent contrast; never use color alone for question status. Focus is visible, keyboard order follows reading order, dialogs return focus, charts expose tables and text summaries, and images require meaningful alt text or an explicit decorative designation.
- Timers use a monotonic local display synchronized to server state when online; announce significant changes without per-second screen-reader interruptions. Reduced-motion preference is respected. User-entered content is preserved through recoverable failures.
- The synthetic web preview's one-minute-per-question countdown is local-only and auto-submits its sample when time expires. It is not a published test policy or a server-enforced deadline.
- The synthetic web preview keeps question bookmarks in client memory across in-app navigation only; they clear on refresh and do not implement account ownership or server authorization.
- The web sample's multi-correct example uses exact-match scoring with no partial credit; this is a preview-only rule, not a published scoring policy or registered production capability.
- The web sample's assertion-reason example displays separate Assertion and Reason statements and uses ordinary single-choice scoring; this preview does not implement a production capability.
- The web sample's numerical example accepts a number without a unit and uses exact numeric matching with no tolerance; this preview-only rule is not a published scoring policy or registered production capability.
- The sample result shows subject and topic correct, incorrect and skipped counts for that attempt only. Accuracy excludes skips and is unavailable with no answers; sample topics and small counts do not measure mastery or implement account-backed analysis.
- Sample answer review displays explanations after submission and offers separate fresh timed retries for incorrect and skipped questions from that sample. These do not implement account-backed revision history or production content review.
- Sample-question notes update in tab memory as typed and are editable from practice setup or answer review. They clear on refresh or page close and are not account-backed; empty notes remain listed until removed.
- Define localized strings, pluralization, right-to-left layouts when a locale is supported, time zones for display, and UTC for storage. Never infer a user's result from missing or stale data.
- Student and admin screens must pass WCAG 2.2 AA web checks and platform screen-reader/scalable-text tests on the approved device matrix. Native SQL encryption, offline results, typography, iconography, final branding, legal copy, and retention policies remain approval-dependent.
