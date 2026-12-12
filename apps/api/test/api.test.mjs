import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp, parsePort } from "../dist/main.js";
import { HttpException } from "@nestjs/common";
import { HttpExceptionFilter } from "../dist/platform/http-exception.filter.js";
import { DatabaseReadinessService } from "../dist/platform/database-readiness.service.js";
import {
  Database,
  DatabaseUnavailableError,
} from "../dist/platform/database.js";
import { Registration } from "../dist/features/identity/registration.js";
import { EmailVerification } from "../dist/features/identity/email-verification.js";
import { PasswordAuthentication } from "../dist/features/identity/password-authentication.js";
import { QuestionDraftRepository } from "../dist/features/question-bank/question-drafts.js";

let app;
let base;
const originalDatabaseUrl = process.env.DATABASE_URL;

before(async () => {
  delete process.env.DATABASE_URL;
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
  if (originalDatabaseUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = originalDatabaseUrl;
  }
});

test("liveness endpoint reports only process liveness", async () => {
  const response = await fetch(`${base}/api/v1/health/live`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { status: "ok" } });
});

test("readiness returns unavailable when PostgreSQL is not configured", async () => {
  const response = await fetch(`${base}/api/v1/health/ready`);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error.code, "internal-error");
  assert.match(body.error.correlationId, /^[0-9a-f-]{36}$/);
  assert.equal(body.error.message, "The request could not be completed.");
});

test("readiness returns unavailable when PostgreSQL cannot be reached", async () => {
  const database = new Database({
    databaseUrl: "postgresql://test:test@127.0.0.1:1/aspiriq_unreachable",
    databasePoolMax: 1,
  });
  const readiness = new DatabaseReadinessService(database);
  try {
    assert.equal(database.configured, true);
    assert.equal(await readiness.isReady(), false);
  } finally {
    await database.onModuleDestroy();
  }
});

test("unconfigured database pool rejects queries without connecting", async () => {
  const database = new Database({
    databaseUrl: undefined,
    databasePoolMax: 10,
  });
  assert.equal(database.configured, false);
  await assert.rejects(
    database.pool.query("SELECT 1"),
    DatabaseUnavailableError,
  );
  await assert.rejects(database.pool.connect(), DatabaseUnavailableError);
  await database.onModuleDestroy();
});

test("composition root resolves feature services against one shared pool", () => {
  const database = app.get(Database);
  assert.equal(database.configured, false);
  for (const token of [
    Registration,
    EmailVerification,
    PasswordAuthentication,
    QuestionDraftRepository,
  ]) {
    assert.ok(app.get(token) instanceof token);
  }
});

test("unknown route uses the safe error envelope", async () => {
  const response = await fetch(`${base}/api/v1/not-found`);
  const body = await response.json();
  assert.equal(response.status, 404);
  assert.equal(body.error.code, "not-found");
  assert.match(body.error.correlationId, /^[0-9a-f-]{36}$/);
  assert.equal(body.error.message, "The requested resource was not found.");
});

test("OpenAPI includes the actual liveness route", async () => {
  const response = await fetch(`${base}/api/docs/openapi.json`);
  const document = await response.json();
  assert.equal(response.status, 200);
  assert.ok(document.paths["/api/v1/health/live"].get);
  assert.ok(document.paths["/api/v1/health/ready"].get);
});

test("port parsing rejects invalid and out-of-range values", () => {
  assert.equal(parsePort(undefined), 3000);
  assert.equal(parsePort("8080"), 8080);
  for (const invalid of ["", "0", "65536", "1.5", "-1", "3e3", " 3000"]) {
    assert.throws(() => parsePort(invalid), /PORT/);
  }
});

test("unexpected errors use a safe 500 envelope without exception details", () => {
  let result;
  const response = {};
  const filter = new HttpExceptionFilter({
    httpAdapter: {
      reply: (target, body, status) => {
        result = { target, body, status };
      },
    },
  });
  const host = { switchToHttp: () => ({ getResponse: () => response }) };
  filter.catch(new Error("sensitive diagnostic"), host);
  assert.equal(result.target, response);
  assert.equal(result.status, 500);
  assert.equal(result.body.error.code, "internal-error");
  assert.equal(
    JSON.stringify(result.body).includes("sensitive diagnostic"),
    false,
  );
  filter.catch(new HttpException("internal detail", 400), host);
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, "request-error");
  assert.equal(JSON.stringify(result.body).includes("internal detail"), false);
});
