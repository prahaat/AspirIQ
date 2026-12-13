import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import {
  RedisRateLimiter,
  RateLimiterUnavailableError,
  UnavailableRateLimiter,
  rateKey,
} from "../dist/platform/rate-limiter.js";
import {
  DevMailboxEmailSender,
  DisabledEmailSender,
  EmailUnavailableError,
} from "../dist/platform/email-sender.js";
import { PublicRegistration } from "../dist/features/identity/public-registration.js";
import { VerificationUnavailableError } from "../dist/features/identity/email-verification.js";

const policy = {
  verificationTtlSeconds: 3600,
  passwordMinLength: 8,
  rateLimitWindowSeconds: 3600,
  registerLimitPerIp: 10,
  registerLimitPerEmail: 3,
  verifyLimitPerIp: 20,
};

class MemoryRateLimiter {
  constructor() {
    this.counts = new Map();
    this.fail = false;
  }
  async consume(key, limit, windowSeconds) {
    if (this.fail) throw new RateLimiterUnavailableError();
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return { allowed: count <= limit, retryAfterSeconds: windowSeconds };
  }
}

// ---- Rate limiter ----

function fakeRedis({ ready = true, replies = [1, 1, 3600], error } = {}) {
  const calls = [];
  return {
    calls,
    isReady: ready,
    multi() {
      return {
        incr: (key) => calls.push(["incr", key]),
        expire: (key, seconds, mode) =>
          calls.push(["expire", key, seconds, mode]),
        ttl: (key) => calls.push(["ttl", key]),
        exec: async () => {
          if (error) throw error;
          return replies;
        },
      };
    },
  };
}

test("Redis limiter counts in a fixed window and reports Retry-After", async () => {
  const client = fakeRedis({ replies: [3, 0, 1200] });
  const limiter = new RedisRateLimiter(client);
  assert.deepEqual(await limiter.consume("k", 3, 3600), {
    allowed: true,
    retryAfterSeconds: 1200,
  });
  assert.deepEqual(client.calls, [
    ["incr", "k"],
    ["expire", "k", 3600, "NX"],
    ["ttl", "k"],
  ]);
  const over = new RedisRateLimiter(fakeRedis({ replies: [4, 0, -1] }));
  assert.deepEqual(await over.consume("k", 3, 600), {
    allowed: false,
    retryAfterSeconds: 600,
  });
});

test("Redis limiter fails closed when Redis is not ready or errors", async () => {
  await assert.rejects(
    new RedisRateLimiter(fakeRedis({ ready: false })).consume("k", 1, 60),
    RateLimiterUnavailableError,
  );
  await assert.rejects(
    new RedisRateLimiter(fakeRedis({ error: new Error("down") })).consume(
      "k",
      1,
      60,
    ),
    RateLimiterUnavailableError,
  );
  await assert.rejects(
    new RedisRateLimiter(fakeRedis({ replies: ["x"] })).consume("k", 1, 60),
    RateLimiterUnavailableError,
  );
  await assert.rejects(
    new UnavailableRateLimiter().consume("k", 1, 60),
    RateLimiterUnavailableError,
  );
});

test("rate keys hash identifiers case-insensitively", () => {
  const key = rateKey("register-email", "Student@Example.test");
  assert.equal(key, rateKey("register-email", "student@example.test"));
  assert.match(key, /^aspiriq:rl:register-email:[A-Za-z0-9_-]{43}$/);
  assert.equal(key.includes("example"), false);
});

// ---- Email ----

test("dev mailbox writes an owner-only message with the link and token", async () => {
  const dir = await mkdtemp(join(tmpdir(), "aspiriq-mailbox-"));
  try {
    const sender = new DevMailboxEmailSender(
      join(dir, "box"),
      "http://localhost:3001/",
    );
    await sender.sendVerification({
      to: "a@example.test",
      token: "T".repeat(43),
    });
    const [file] = await readdir(join(dir, "box"));
    const body = await readFile(join(dir, "box", file), "utf8");
    assert.match(body, /^To: a@example\.test/);
    assert.ok(
      body.includes(
        `http://localhost:3001/verify-email#token=${"T".repeat(43)}`,
      ),
    );
    if (process.platform !== "win32") {
      assert.equal((await stat(join(dir, "box", file))).mode & 0o777, 0o600);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("disabled email sender refuses to deliver", async () => {
  await assert.rejects(
    new DisabledEmailSender().sendVerification({ to: "a", token: "b" }),
    EmailUnavailableError,
  );
});

// ---- Registration flow ----

function flowWith({ create, reissue, send }) {
  const sent = [];
  const flow = new PublicRegistration(
    { createPending: create },
    { reissue },
    {
      sendVerification: async (message) => {
        if (send) await send(message);
        sent.push(message);
      },
    },
    policy,
  );
  return { flow, sent };
}

const unique = Object.assign(new Error("duplicate"), { code: "23505" });

test("new address creates a pending account and emails the link", async () => {
  const { flow, sent } = flowWith({
    create: async (input, ttl) => {
      assert.deepEqual(input, { email: "new@example.test" });
      assert.equal(ttl, 3600);
      return { userId: "u", email: "new@example.test", token: "t1" };
    },
  });
  assert.equal(await flow.process("new@example.test"), "created");
  assert.deepEqual(sent, [{ to: "new@example.test", token: "t1" }]);
});

test("pending address gets a fresh challenge; active address is ignored", async () => {
  const pending = flowWith({
    create: async () => {
      throw unique;
    },
    reissue: async () => ({ email: "p@example.test", token: "t2" }),
  });
  assert.equal(await pending.flow.process("p@example.test"), "reissued");
  assert.deepEqual(pending.sent, [{ to: "p@example.test", token: "t2" }]);

  const active = flowWith({
    create: async () => {
      throw unique;
    },
    reissue: async () => {
      throw new VerificationUnavailableError();
    },
  });
  assert.equal(await active.flow.process("a@example.test"), "ignored");
  assert.deepEqual(active.sent, []);
});

test("unexpected and delivery failures are contained", async () => {
  const broken = flowWith({
    create: async () => {
      throw new Error("db down");
    },
  });
  assert.equal(await broken.flow.process("x@example.test"), "failed");
  const reissueBroken = flowWith({
    create: async () => {
      throw unique;
    },
    reissue: async () => {
      throw new Error("db down");
    },
  });
  assert.equal(await reissueBroken.flow.process("x@example.test"), "failed");
  const noMail = flowWith({
    create: async () => ({ email: "x@example.test", token: "t" }),
    send: async () => {
      throw new EmailUnavailableError();
    },
  });
  assert.equal(await noMail.flow.process("x@example.test"), "failed");
});

test("start runs in the background and idle waits for it", async () => {
  const { flow, sent } = flowWith({
    create: async () => ({ email: "bg@example.test", token: "t" }),
  });
  flow.start("bg@example.test");
  assert.equal(sent.length, 0);
  await flow.idle();
  assert.equal(sent.length, 1);
});

// ---- HTTP contract (no database: background work fails and is only logged) ----

let app;
let base;
const limiter = new MemoryRateLimiter();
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
      rateLimiter: limiter,
      emailSender: { sendVerification: async () => {} },
    },
  });
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/auth`;
});

after(async () => {
  await app.get(PublicRegistration).idle();
  await app.close();
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function post(path, body, headers = {}) {
  return fetch(`${base}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("register answers 202 with a fixed body for any well-formed email", async () => {
  limiter.counts.clear();
  const response = await post("register", { email: "someone@example.test" });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { data: { status: "accepted" } });
});

test("register rejects malformed input with field-level validation errors", async () => {
  limiter.counts.clear();
  const cases = [
    [{ email: "not-an-email" }, "email"],
    [{}, "email"],
    [{ email: "a@example.test", password: "x" }, "body"],
    [["a@example.test"], "body"],
  ];
  for (const [body, field] of cases) {
    const response = await post("register", body);
    const json = await response.json();
    assert.equal(response.status, 422);
    assert.equal(json.error.code, "validation-error");
    assert.equal(json.error.details[0].field, field);
  }
});

test("register is rate limited per address with Retry-After", async () => {
  limiter.counts.clear();
  for (let i = 0; i < policy.registerLimitPerEmail; i++) {
    assert.equal(
      (await post("register", { email: "Limit@example.test" })).status,
      202,
    );
  }
  const response = await post("register", { email: "limit@EXAMPLE.test" });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "3600");
  assert.equal((await response.json()).error.code, "rate-limited");
});

test("register is rate limited per IP", async () => {
  limiter.counts.clear();
  let last;
  for (let i = 0; i <= policy.registerLimitPerIp; i++) {
    last = await post("register", { email: `ip${i}@example.test` });
  }
  assert.equal(last.status, 429);
});

test("auth endpoints fail closed when rate limiting is unavailable", async () => {
  limiter.fail = true;
  try {
    const register = await post("register", { email: "a@example.test" });
    assert.equal(register.status, 503);
    assert.equal((await register.json()).error.code, "service-unavailable");
    const verify = await post("verify-email", {});
    assert.equal(verify.status, 503);
  } finally {
    limiter.fail = false;
  }
});

test("verify-email validates token, name and password length", async () => {
  limiter.counts.clear();
  const response = await post("verify-email", {
    token: "short",
    displayName: "",
    password: "1234567",
  });
  const json = await response.json();
  assert.equal(response.status, 422);
  assert.deepEqual(
    json.error.details.map((d) => d.field),
    ["token", "displayName", "password"],
  );
  assert.equal(JSON.stringify(json).includes("1234567"), false);
});

test("verify-email reports a database outage as 503", async () => {
  limiter.counts.clear();
  const response = await post("verify-email", {
    token: "A".repeat(43),
    displayName: "Student",
    password: "long enough password",
  });
  assert.equal(response.status, 503);
});

test("malformed JSON is rejected without echoing the body", async () => {
  limiter.counts.clear();
  const response = await post("register", '{"email": "a@example.test"');
  const json = await response.json();
  assert.equal(response.status, 400);
  assert.equal(json.error.code, "request-error");
});
