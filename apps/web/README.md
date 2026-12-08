# AspirIQ web preview

This Next.js App Router project provides the responsive web shell and a local synthetic practice flow with single-choice, multi-correct, assertion-reason, and numerical examples. The practice flow includes a question palette, in-memory review markers, exact-match multi-correct scoring with no partial credit, exact numeric matching with no tolerance, a one-minute-per-question countdown that locally auto-submits, and tab-memory bookmarks across in-app navigation. The assertion-reason sample uses ordinary single-choice scoring. These preview rules are not exam scoring policies or registered production capabilities. The dashboard summary and bookmarks clear on refresh; neither is account-backed. The preview timer is not synchronized to or enforced by a server. Attempts, review markers, and results are unofficial and are not persisted or sent to a server. Authentication, API-backed data, server-managed tests, and saved student data are not implemented.

The result includes subject and topic breakdowns for the current sample: correct, incorrect, skipped, and accuracy over answered questions. Accuracy is unavailable for groups with no answers. Topic labels are synthetic preview metadata, and the small samples do not measure mastery. Production account-backed analysis remains unimplemented.

The result shows sample answers and explanations after submission and offers separate retries for incorrect and skipped questions. Each retry starts a fresh timed sample without carrying over responses, replaces the current result, and counts as a new local attempt. Neither revision history nor explanations are production-reviewed or account-backed.

Sample-question notes can be edited in answer review and revisited from the practice setup during in-app navigation. They update as typed, are limited to 1,000 characters, and stay only in the current app session; refresh or closing the page clears them. An emptied note remains listed until explicitly removed. No notes are sent to a server or saved to an account.

## Run locally

With Node.js 24 and npm, run from this directory:

```powershell
npm ci
npm run dev -- --port 3001
```

Open `http://localhost:3001`. Use `/practice` for the local synthetic sample and `/preview` for the feature-status summary. Do not enter real student data into a development environment.

## Validate

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```
