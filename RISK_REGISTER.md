# Risk Register

**Live document.** Review at the start of each iteration. Seeded by the takeover audit on 2026-12-11. Likelihood and impact: Low / Medium / High.

| ID | Risk | Likelihood | Impact | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|
| R-1 | Launch blocked by unassigned owners and undecided legal/consent obligations | High | High | E0-1, E0-2 now, in parallel with engineering | Prabhi | Open |
| R-2 | No licensed NEET content at launch | High | High | E0-3 content sourcing plan | Product Owner (unassigned) | Open |
| R-3 | Processing minors' data without guardian-consent design | Medium | High | Jurisdiction decision; consent flow before real users | Privacy Owner (unassigned) | Open |
| R-4 | Single maintainer and single runner machine (bus factor 1) | High | High | Distinct backup owner; hosted-runner fallback already exists | Prabhi | Open |
| R-5 | Authentication abuse (credential stuffing, scrypt exhaustion) when endpoints open | Medium | High | Rate limits, throttled hashing, monitoring before exposure. Registration and verification limits (#50) and login limits plus a hashing concurrency cap (#52), all failing closed; monitoring still missing | Security Owner (unassigned) | Open |
| R-6 | Server scoring diverges from preview behaviour students have seen | Medium | Medium | Single scorer implementation; preview clearly labelled | Tech lead | Open |
| R-7 | Scope creep from broad requirement labels into the first release | Medium | Medium | Keep Iterations 1–3 boundary (§1.6) | Product Owner | Open |
| R-8 | Self-hosted runners execute external PR code | Low | High | Isolation of runner machines (accepted by user, documented) | Prabhi | Open |

## Related

- Security gaps: [`docs/takeover/06-gap-analysis.md`](docs/takeover/06-gap-analysis.md#security-gaps)
- Launch decisions that retire R-1 to R-3: [`BACKLOG.md` epic E0](BACKLOG.md#e0--governance-and-launch-decisions-p0)
- Threat cases: [`docs/02-system-architecture-and-data.md` §7.5](docs/02-system-architecture-and-data.md#75-threat-cases-and-controls)
