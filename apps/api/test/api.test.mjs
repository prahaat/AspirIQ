import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp, parsePort } from "../dist/main.js";
import { HttpException } from "@nestjs/common";
import {
  HttpExceptionFilter,
  errorForStatus,
} from "../dist/platform/http-exception.filter.js";
import { ApiError } from "../dist/platform/api-error.js";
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

const logLines = [];

before(async () => {
  delete process.env.DATABASE_URL;
  app = await createApp({ logSink: (line) => logLines.push(JSON.parse(line)) });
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
  assert.equal(body.error.code, "service-unavailable");
  assert.match(body.error.correlationId, /^[0-9a-f-]{36}$/);
  assert.equal(
    body.error.message,
    "The service is temporarily unavailable. Try again later.",
  );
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
  assert.ok(document.paths["/api/v1/auth/register"].post);
  assert.ok(document.paths["/api/v1/auth/verify-email"].post);
  assert.ok(document.paths["/api/v1/auth/login"].post);
  assert.ok(document.paths["/api/v1/auth/me"].get);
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

function captureFilter() {
  const out = { logs: [] };
  const filter = new HttpExceptionFilter(
    {
      httpAdapter: {
        reply: (target, body, status) => {
          out.result = { target, body, status };
        },
      },
    },
    (line) => out.logs.push(JSON.parse(line)),
  );
  return { filter, out };
}

const hostFor = (request) => ({
  switchToHttp: () => ({
    getResponse: () => ({}),
    getRequest: () => request,
  }),
});

test("each documented status maps to a stable code and safe message", () => {
  const expected = {
    400: "request-error",
    401: "unauthorized",
    403: "forbidden",
    404: "not-found",
    405: "request-error",
    409: "conflict",
    422: "validation-error",
    429: "rate-limited",
    500: "internal-error",
    502: "internal-error",
    503: "service-unavailable",
  };
  const { filter, out } = captureFilter();
  for (const [status, code] of Object.entries(expected)) {
    filter.catch(
      new HttpException("internal detail", Number(status)),
      hostFor({ correlationId: "req-test-0001" }),
    );
    assert.equal(out.result.status, Number(status));
    assert.equal(out.result.body.error.code, code);
    assert.equal(
      out.result.body.error.message,
      errorForStatus(Number(status)).message,
    );
    assert.equal(out.result.body.error.correlationId, "req-test-0001");
    assert.equal(
      JSON.stringify(out.result.body).includes("internal detail"),
      false,
    );
  }
});

test("ApiError carries its own code, safe message and field details", () => {
  const { filter, out } = captureFilter();
  filter.catch(
    new ApiError(
      409,
      "response-revision-conflict",
      "The response has changed.",
      [{ field: "expectedRevision", issue: "stale" }],
    ),
    hostFor({ correlationId: "req-test-0002" }),
  );
  assert.equal(out.result.status, 409);
  assert.deepEqual(out.result.body, {
    error: {
      code: "response-revision-conflict",
      message: "The response has changed.",
      details: [{ field: "expectedRevision", issue: "stale" }],
      correlationId: "req-test-0002",
    },
  });
  assert.throws(() => new ApiError(400, "Bad Code", "x"), /kebab/);
});

test("5xx errors log the error type and correlation ID, never the message", () => {
  const { filter, out } = captureFilter();
  filter.catch(
    new TypeError("password=hunter2"),
    hostFor({ correlationId: "req-test-0003" }),
  );
  assert.equal(out.logs.length, 1);
  assert.equal(out.logs[0].level, "error");
  assert.equal(out.logs[0].errorType, "TypeError");
  assert.equal(out.logs[0].correlationId, "req-test-0003");
  assert.equal(JSON.stringify(out.logs).includes("hunter2"), false);
});

test("requests get a correlation ID header and one structured log line", async () => {
  logLines.length = 0;
  const response = await fetch(`${base}/api/v1/health/live?token=secret-value`);
  const id = response.headers.get("x-request-id");
  assert.match(id, /^[0-9a-f-]{36}$/);
  await new Promise((resolve) => setImmediate(resolve));
  const line = logLines.find((entry) => entry.correlationId === id);
  assert.ok(line);
  assert.equal(line.msg, "request");
  assert.equal(line.level, "info");
  assert.equal(line.method, "GET");
  assert.equal(line.route, "/api/v1/health/live");
  assert.equal(line.status, 200);
  assert.equal(typeof line.durationMs, "number");
  assert.equal(JSON.stringify(logLines).includes("secret-value"), false);
});

test("a safe inbound X-Request-Id is propagated to the header, log and error body", async () => {
  logLines.length = 0;
  const response = await fetch(`${base}/api/v1/missing/abc123`, {
    headers: { "X-Request-Id": "client-req-12345" },
  });
  const body = await response.json();
  assert.equal(response.headers.get("x-request-id"), "client-req-12345");
  assert.equal(body.error.correlationId, "client-req-12345");
  await new Promise((resolve) => setImmediate(resolve));
  const line = logLines.find(
    (entry) => entry.correlationId === "client-req-12345",
  );
  // Nest answers unknown paths from a wildcard route; the log keeps its template.
  assert.equal(line.route.includes("abc123"), false);
  assert.equal(line.status, 404);
  assert.equal(JSON.stringify(logLines).includes("abc123"), false);
});

test("an unsafe inbound X-Request-Id is replaced", async () => {
  for (const unsafe of ["short", "has space injected!!", "x".repeat(129)]) {
    const response = await fetch(`${base}/api/v1/health/live`, {
      headers: { "X-Request-Id": unsafe },
    });
    assert.match(response.headers.get("x-request-id"), /^[0-9a-f-]{36}$/);
  }
});

test("auth endpoints are hidden unless AUTH_ENABLED=true", async () => {
  const me = await fetch(`${base}/api/v1/auth/me`);
  assert.equal(me.status, 404);
  for (const path of ["register", "verify-email", "login"]) {
    const response = await fetch(`${base}/api/v1/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.test" }),
    });
    assert.equal(response.status, 404);
  }
});
