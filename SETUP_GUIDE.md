# AspirIQ Setup Guide

How to get a working development environment. The command reference also lives in [`README.md`](README.md#run-locally); keep both in step.

## 1. Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Git | any recent | All |
| Node.js | 24.16.0 (CI pin; API `engines` requires `>=24 <25`) | API, web, mobile |
| npm | 11.x (11.13.0 used locally) | All JS packages |
| Docker with Compose v2 | recent | Local PostgreSQL, Redis and API |
| PostgreSQL client (optional) | 17 | Inspecting the database |
| Python | 3.x | Doc checker and pipeline tooling tests |
| Android: Java 17 + Android SDK | — | Native mobile builds / preview APK |
| iOS: Xcode (macOS) | — | Native iOS builds |

Each app has its own `package.json` and lockfile; there is no root workspace. Always use `npm ci`.

## 2. Clone

```bash
git clone https://github.com/prahaat/AspirIQ.git
cd AspirIQ
```

## 3. Backend with Docker Compose (recommended)

```bash
cp .env.example .env            # PowerShell: Copy-Item .env.example .env
docker compose up --build -d
docker compose exec api npm run db:migrate
curl http://localhost:3000/api/v1/health/ready
```

- Ports bind to `127.0.0.1` only: API 3000, PostgreSQL 5432, Redis 6379 (override via `.env`).
- `.env.example` values are for local use only. Never reuse them anywhere else and never commit `.env`.
- `docker compose down` keeps data; `docker compose down -v` deletes the database and Redis volumes.
- Redis is started and passed as `REDIS_URL`, but nothing uses it yet.

## 4. API on the host

```bash
cd apps/api
npm ci
npm run build
DATABASE_URL=postgresql://aspiriq_dev:<password>@localhost:5432/aspiriq_dev npm run db:migrate
DATABASE_URL=... npm start
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Integer 1–65535 |
| `DATABASE_URL` | unset | Required for readiness and migrations. Must be a `postgres://` or `postgresql://` URL that names a database |
| `DATABASE_POOL_MAX` | 10 | Integer 1–100; size of the single shared PostgreSQL pool |
| `NODE_ENV` | unset | `development`, `test` or `production` when set. `production` together with `AUTH_ENABLED=true` aborts startup on purpose |
| `AUTH_ENABLED` | unset | `true` or `false`; leave unset or `false` |

The API validates these keys at startup (`src/platform/config.ts`). An invalid value stops startup with an error that names the key but never prints the value.

## 5. Web preview

```bash
cd apps/web
npm ci
npm run dev -- --port 3001
```

Open `http://localhost:3001`. Pages: `/`, `/practice`, `/preview`. The web app does not call the API yet.

## 6. Mobile preview

```bash
cd apps/mobile
npm ci
npm start
```

Offline practice needs SQLCipher, which Expo Go does not include, so use a development or native build on an Android/iOS device or emulator. To build an internal Android preview APK on Windows, run `.\scripts\build-preview-apk.ps1` from `apps/mobile`, or run the **Build Android preview APK** workflow in GitHub Actions.

## 7. Running the database integration tests

Use a disposable database whose name starts with `aspiriq_test_`. The tests refuse any other name.

```bash
createdb aspiriq_test_local
cd apps/api
DATABASE_URL=postgresql://<user>@localhost:5432/aspiriq_test_local npm run db:migrate
DATABASE_URL=postgresql://<user>@localhost:5432/aspiriq_test_local npm run test:db
```

## 8. Verify your setup

Run the checks in [`TESTING_GUIDE.md`](TESTING_GUIDE.md#quick-reference). On a clean clone at `e20bedb` all of them pass.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `/health/ready` returns 503 | `DATABASE_URL` unset or PostgreSQL not running; check `docker compose ps` |
| `POSTGRES_PASSWORD` error from Compose | `.env` missing; copy `.env.example` |
| Mobile "SQLCipher is unavailable in this app build" | Running in Expo Go; use a native build |
| DB tests refuse to run | Database name must start with `aspiriq_test_` |
| Windows Android build path errors | Use `build-preview-apk.ps1`, which builds from a short path |
