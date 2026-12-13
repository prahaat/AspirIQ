import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import {
  HashCapacityError,
  HashLimiter,
} from "../dist/platform/hash-limiter.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";

test("hash limiter caps concurrency, queues, then rejects", async () => {
  const limiter = new HashLimiter(1, 1);
  let release;
  const order = [];
  const first = limiter.run(
    () =>
      new Promise((resolve) => {
        release = resolve;
        order.push("first");
      }),
  );
  const second = limiter.run(async () => order.push("second"));
  await assert.rejects(
    limiter.run(async () => "third"),
    HashCapacityError,
  );
  assert.deepEqual(order, ["first"]);
  release();
  await first;
  await second;
  assert.deepEqual(order, ["first", "second"]);
  assert.equal(await limiter.run(async () => "after"), "after");
});

test("hash limiter releases its slot when work fails", async () => {
  const limiter = new HashLimiter(1, 0);
  await assert.rejects(
    limiter.run(async () => {
      throw new Error("boom");
    }),
    /boom/,
  );
  assert.equal(await limiter.run(async () => "ok"), "ok");
});

test("access tokens with a bad format are rejected without a query", async () => {
  let queried = false;
  const tokens = new AccessTokens({
    query: async () => {
      queried = true;
      return { rows: [] };
    },
  });
  assert.equal(await tokens.resolve("short"), null);
  assert.equal(await tokens.resolve(`${"A".repeat(42)}!`), null);
  assert.equal(queried, false);
});

test("access token lookup returns the actor from the server row", async () => {
  const tokens = new AccessTokens({
    query: async (sql, params) => {
      assert.match(sql, /revoked_at IS NULL/);
      assert.match(params[0], /^[0-9a-f]{64}$/);
      return { rows: [{ id: "s1", user_id: "u1", family_id: "f1" }] };
    },
  });
  assert.deepEqual(await tokens.resolve("A".repeat(43)), {
    userId: "u1",
    sessionId: "s1",
    familyId: "f1",
  });
});

// ---- HTTP contract without a database ----

let app;
let base;
const counts = new Map();
const original = {
  AUTH_ENABLED: process.env.AUTH_ENABLED,
  DATABASE_URL: process.env.DATABASE_URL,
};

before(async () => {
  process.env.AUTH_ENABLED = "true";
  delete process.env.DATABASE_URL;
  app = await createApp({
    logSink: () => {},
    overrides: {
      rateLimiter: {
        consume: async (key, limit, window) => {
          const count = (counts.get(key) ?? 0) + 1;
          counts.set(key, count);
          return { allowed: count <= limit, retryAfterSeconds: window };
        },
      },
      emailSender: { sendVerification: async () => {} },
    },
  });
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/auth`;
});

after(async () => {
  await app.close();
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const login = (body) =>
  fetch(`${base}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("login validates its body strictly", async () => {
  counts.clear();
  for (const [body, field] of [
    [{ email: "bad", password: "x" }, "email"],
    [{ email: "a@example.test", password: "" }, "password"],
    [{ email: "a@example.test", password: "x", remember: true }, "body"],
  ]) {
    const response = await login(body);
    const json = await response.json();
    assert.equal(response.status, 422);
    assert.equal(json.error.details[0].field, field);
  }
});

test("login is rate limited per account with Retry-After", async () => {
  counts.clear();
  let last;
  for (let i = 0; i <= 5; i++) {
    last = await login({ email: "Target@example.test", password: "x" });
  }
  assert.equal(last.status, 429);
  assert.equal(last.headers.get("retry-after"), "3600");
});

test("login reports a database outage as 503", async () => {
  counts.clear();
  const response = await login({ email: "a@example.test", password: "x" });
  assert.equal(response.status, 503);
});

test("/me requires a bearer token", async () => {
  for (const headers of [
    {},
    { authorization: "Bearer short" },
    { authorization: `Basic ${"A".repeat(43)}` },
  ]) {
    const response = await fetch(`${base}/me`, { headers });
    const json = await response.json();
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("www-authenticate"), "Bearer");
    assert.equal(json.error.code, "unauthorized");
  }
});

const refresh = (body) =>
  fetch(`${base}/refresh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("refresh validates its body and is rate limited per IP", async () => {
  counts.clear();
  for (const body of [
    {},
    { refreshToken: "short" },
    { refreshToken: "A".repeat(43), x: 1 },
  ]) {
    assert.equal((await refresh(body)).status, 422);
  }
  counts.clear();
  let last;
  for (let i = 0; i <= 60; i++) last = await refresh({});
  assert.equal(last.status, 429);
});

test("logout and session endpoints require a bearer token", async () => {
  const logout = await fetch(`${base}/logout`, { method: "POST" });
  assert.equal(logout.status, 401);
  const root = base.replace("/auth", "");
  const list = await fetch(`${root}/me/sessions`);
  assert.equal(list.status, 401);
  const revoke = await fetch(
    `${root}/me/sessions/${"0".repeat(8)}-0000-0000-0000-${"0".repeat(12)}`,
    {
      method: "DELETE",
    },
  );
  assert.equal(revoke.status, 401);
});
