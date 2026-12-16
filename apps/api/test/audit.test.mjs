import assert from "node:assert/strict";
import { test } from "node:test";
import {
  recordAudit,
  REDACTED,
  redactDetails,
} from "../dist/platform/audit.js";
import {
  currentCorrelationId,
  requestContext,
} from "../dist/platform/request-context.js";

test("secret-looking keys are redacted at any depth", () => {
  const details = redactDetails({
    code: "NEET",
    password: "hunter2",
    refreshToken: "abc",
    nested: { passwordHash: "x", answerKey: { correctOptionId: "a" } },
    list: [{ otp: "123456", name: "ok" }],
  });
  assert.deepEqual(details, {
    code: "NEET",
    password: REDACTED,
    refreshToken: REDACTED,
    nested: { passwordHash: REDACTED, answerKey: REDACTED },
    list: [{ otp: REDACTED, name: "ok" }],
  });
  assert.doesNotMatch(JSON.stringify(details), /hunter2|123456/);
});

test("details are bounded in length, depth and size", () => {
  const long = redactDetails({ text: "x".repeat(500) });
  assert.equal(long.text.length, 201);
  assert.deepEqual(redactDetails({ a: { b: { c: { d: { e: 1 } } } } }), {
    a: { b: { c: { d: REDACTED } } },
  });
  assert.equal(redactDetails({ items: Array(100).fill(1) }).items.length, 50);
  const huge = Object.fromEntries(
    Array.from({ length: 50 }, (_, i) => [`field${i}`, "y".repeat(150)]),
  );
  assert.deepEqual(redactDetails(huge), { truncated: true });
  assert.deepEqual(
    redactDetails({ n: Number.NaN, f: () => 1, ok: true, none: null }),
    { n: null, f: REDACTED, ok: true, none: null },
  );
  assert.deepEqual(redactDetails(), {});
});

test("recordAudit writes on the caller's client with the request ID", async () => {
  const calls = [];
  const client = { query: async (sql, params) => calls.push({ sql, params }) };
  const middleware = requestContext(() => {});
  const request = {
    method: "POST",
    headers: { "x-request-id": "req-12345678" },
  };
  const response = { statusCode: 200, setHeader() {}, on() {} };
  assert.equal(currentCorrelationId(), null);
  await new Promise((resolve, reject) => {
    middleware(request, response, () => {
      Promise.resolve()
        .then(async () => {
          assert.equal(currentCorrelationId(), "req-12345678");
          await recordAudit(client, {
            actorUserId: "u1",
            action: "exam.version.published",
            resourceType: "exam_version",
            resourceId: "v1",
            scope: { type: "exam", id: "e1" },
            details: { version: 2, token: "secret" },
          });
        })
        .then(resolve, reject);
    });
  });
  assert.match(calls[0].sql, /INSERT INTO audit_event/);
  assert.deepEqual(calls[0].params.slice(0, 7), [
    "u1",
    "exam.version.published",
    "exam_version",
    "v1",
    "exam",
    "e1",
    "req-12345678",
  ]);
  assert.deepEqual(JSON.parse(calls[0].params[7]), {
    version: 2,
    token: REDACTED,
  });

  await recordAudit(client, {
    actorUserId: null,
    action: "user.role.granted",
    resourceType: "app_user",
    resourceId: null,
  });
  assert.deepEqual(calls[1].params.slice(4), ["global", null, null, "{}"]);
});
