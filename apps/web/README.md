# AspirIQ web preview

This Next.js App Router project provides the responsive web shell and a local single-choice sample-practice flow. The practice flow uses project-created synthetic questions and includes a question palette with in-memory review markers; a tab-local dashboard summary tracks completed samples until refresh. Attempts, review markers, and results are unofficial and are not persisted or sent to a server. Authentication, API-backed data, server-managed tests, and saved student data are not implemented.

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
