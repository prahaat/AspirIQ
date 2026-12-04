import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp, parsePort } from "../dist/main.js";
import { HttpException } from "@nestjs/common";
import { HttpExceptionFilter } from "../dist/platform/http-exception.filter.js";

let app;
let base;

before(async () => {
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
});

test("liveness endpoint reports only process liveness", async () => {
  const response = await fetch(`${base}/api/v1/health/live`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { status: "ok" } });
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
