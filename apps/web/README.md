# AspirIQ web preview

This Next.js App Router project provides the responsive web shell, system light/dark theme tokens, and overview/preview routes. It is a UI foundation only: authentication, API-backed data, server-managed tests, and student data storage are not implemented.

## Run locally

With Node.js 24 and npm, run from this directory:

```powershell
npm ci
npm run dev -- --port 3001
```

Open `http://localhost:3001`. The separate `/preview` route explains which capabilities are and are not available. Do not enter real student data into a development environment.

## Validate

```powershell
npm run lint
npm run typecheck
npm run build
```
