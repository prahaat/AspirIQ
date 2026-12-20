import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import {
  AnswerValidationError,
  AttemptConflictError,
  AttemptNotFoundError,
  Attempts,
  requestHash,
  SAVE_GRACE_SECONDS,
} from "../dist/features/test-delivery/attempts.js";
import { readResponse } from "../dist/features/test-delivery/attempts.controller.js";

const TEST = "ec57a19a-29ba-4c49-9ce7-a6f35af11877";
const ATTEMPT = "7b195a1e-1b14-413d-99dc-7a8be66731ce";
const QV = "91d55c81-2fd8-4bbc-a26a-70ac5084e31a";
const now = new Date("2026-12-20T10:00:00Z");

const attemptRow = (overrides = {}) => ({
  attemptId: ATTEMPT,
  testId: TEST,
  status: "in_progress",
  startedAt: new Date(now.getTime() - 60_000),
  deadlineAt: new Date(now.getTime() + 60_000),
  serverTime: now,
  ...overrides,
});

const stored = (overrides = {}) => ({
  questionVersionId: QV,
  selectedOptionId: "a",
  markedForReview: false,
  revision: 1,
  savedAt: now,
  idempotencyKey: "old-key-1",
  requestHash: "0".repeat(64),
  ...overrides,
});

function fakePool({
  test = true,
  inserted = true,
  attempt = attemptRow(),
  item = true,
  response = null,
} = {}) {
  const calls = [];
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    if (/FROM test WHERE id = \$1 AND user_id/.test(sql)) {
      return { rows: test ? [{ durationSeconds: 600, examId: "e1" }] : [] };
    }
    if (/INSERT INTO attempt \(/.test(sql)) {
      return { rows: inserted ? [attemptRow()] : [] };
    }
    if (/FROM attempt a/.test(sql)) return { rows: attempt ? [attempt] : [] };
    if (/FROM test_item i JOIN question_version/.test(sql)) {
      return {
        rows: item ? [{ options: [{ id: "a" }, { id: "b" }] }] : [],
      };
    }
    if (
      /FROM attempt_response\s+WHERE attempt_id = \$1 AND question_version_id/.test(
        sql,
      )
    ) {
      return { rows: response ? [response] : [] };
    }
    if (/FROM attempt_response/.test(sql)) {
      return { rows: response ? [stored()] : [] };
    }
    if (/UPDATE attempt_response|INSERT INTO attempt_response/.test(sql)) {
      return {
        rows: [
          {
            questionVersionId: QV,
            selectedOptionId: params[3],
            markedForReview: params[4],
            revision: /UPDATE/.test(sql) ? 2 : 1,
            savedAt: now,
          },
        ],
      };
    }
    return { rowCount: 1, rows: [] };
  };
  return {
    calls,
    pool: { connect: async () => ({ query: run, release() {} }), query: run },
  };
}

const input = (overrides = {}) => ({
  expectedRevision: 0,
  selectedOptionId: "a",
  markedForReview: false,
  ...overrides,
});

// ---- Input ----

test("save bodies are strict", () => {
  const ok = [];
  assert.deepEqual(
    readResponse(
      {
        expectedRevision: 2,
        answer: { selectedOptionId: "b" },
        markedForReview: true,
      },
      ok,
    ),
    { expectedRevision: 2, selectedOptionId: "b", markedForReview: true },
  );
  assert.deepEqual(ok, []);
  const cleared = [];
  assert.equal(
    readResponse(
      { expectedRevision: 0, answer: null, markedForReview: false },
      cleared,
    ).selectedOptionId,
    null,
  );
  assert.deepEqual(cleared, []);
  for (const [body, field] of [
    [
      { expectedRevision: -1, answer: null, markedForReview: false },
      "expectedRevision",
    ],
    [
      { expectedRevision: 1.5, answer: null, markedForReview: false },
      "expectedRevision",
    ],
    [{ expectedRevision: 0, markedForReview: false }, "answer"],
    [{ expectedRevision: 0, answer: ["a"], markedForReview: false }, "answer"],
    [
      {
        expectedRevision: 0,
        answer: { selectedOptionId: "a", x: 1 },
        markedForReview: false,
      },
      "answer",
    ],
    [
      {
        expectedRevision: 0,
        answer: { selectedOptionId: "a b" },
        markedForReview: false,
      },
      "answer",
    ],
    [
      { expectedRevision: 0, answer: null, markedForReview: "yes" },
      "markedForReview",
    ],
  ]) {
    const issues = [];
    readResponse(body, issues);
    assert.deepEqual(
      issues,
      [{ field, issue: "invalid" }],
      JSON.stringify(body),
    );
  }
  assert.throws(() => readResponse({ extra: 1 }, []), { status: 422 });
});

test("the request hash covers the whole save", () => {
  const base = requestHash(QV, input());
  assert.match(base, /^[0-9a-f]{64}$/);
  assert.equal(requestHash(QV, input()), base);
  assert.notEqual(requestHash(QV, input({ selectedOptionId: "b" })), base);
  assert.notEqual(requestHash(QV, input({ markedForReview: true })), base);
  assert.notEqual(requestHash(QV, input({ expectedRevision: 1 })), base);
});

// ---- Service ----

test("start creates and audits once, then resumes", async () => {
  const fresh = fakePool();
  const created = await new Attempts(fresh.pool).start("u1", TEST);
  assert.equal(created.created, true);
  assert.ok(
    fresh.calls.some((call) => /INSERT INTO audit_event/.test(call.sql)),
  );
  const insert = fresh.calls.find((call) =>
    /INSERT INTO attempt \(/.test(call.sql),
  );
  assert.deepEqual(insert.params, [TEST, "u1", 600]);

  const again = fakePool({ inserted: false });
  const resumed = await new Attempts(again.pool).start("u1", TEST);
  assert.equal(resumed.created, false);
  assert.ok(
    !again.calls.some((call) => /INSERT INTO audit_event/.test(call.sql)),
  );

  await assert.rejects(
    new Attempts(fakePool({ test: false }).pool).start("u2", TEST),
    AttemptNotFoundError,
  );
  await assert.rejects(
    new Attempts(fakePool({ inserted: false, attempt: null }).pool).start(
      "u1",
      TEST,
    ),
    /vanished/,
  );
});

test("reading reports expiry from the server clock", async () => {
  const open = await new Attempts(fakePool({ response: stored() }).pool).get(
    "u1",
    ATTEMPT,
  );
  assert.equal(open.status, "in_progress");
  assert.equal(open.responses.length, 1);
  const late = await new Attempts(
    fakePool({
      attempt: attemptRow({ deadlineAt: new Date(now.getTime() - 1) }),
    }).pool,
  ).get("u1", ATTEMPT);
  assert.equal(late.status, "expired");
  await assert.rejects(
    new Attempts(fakePool({ attempt: null }).pool).get("u2", ATTEMPT),
    AttemptNotFoundError,
  );
});

test("saves insert, update, replay and refuse in the right order", async () => {
  const first = fakePool();
  const saved = await new Attempts(first.pool).save(
    "u1",
    ATTEMPT,
    QV,
    "key-0001",
    input(),
  );
  assert.equal(saved.response.revision, 1);
  assert.equal(saved.replayed, false);
  assert.ok(
    first.calls.some((call) => /INSERT INTO attempt_response/.test(call.sql)),
  );
  assert.ok(
    first.calls.some(
      (call) => /FOR UPDATE/.test(call.sql) && /FROM attempt a/.test(call.sql),
    ),
  );

  const next = fakePool({ response: stored() });
  const updated = await new Attempts(next.pool).save(
    "u1",
    ATTEMPT,
    QV,
    "key-0002",
    input({ expectedRevision: 1, selectedOptionId: "b" }),
  );
  assert.equal(updated.response.revision, 2);

  const hash = requestHash(QV, input());
  const replayPool = fakePool({
    response: stored({ idempotencyKey: "key-0001", requestHash: hash }),
    // Replays work even after the deadline.
    attempt: attemptRow({ deadlineAt: new Date(now.getTime() - 3_600_000) }),
  });
  const replay = await new Attempts(replayPool.pool).save(
    "u1",
    ATTEMPT,
    QV,
    "key-0001",
    input(),
  );
  assert.equal(replay.replayed, true);
  assert.ok(
    !replayPool.calls.some((call) => /UPDATE attempt_response/.test(call.sql)),
  );

  const conflict = (reason) => (error) =>
    error instanceof AttemptConflictError && error.reason === reason;
  await assert.rejects(
    new Attempts(
      fakePool({ response: stored({ idempotencyKey: "key-0001" }) }).pool,
    ).save("u1", ATTEMPT, QV, "key-0001", input({ selectedOptionId: "b" })),
    conflict("idempotency-key-reused"),
  );
  await assert.rejects(
    new Attempts(fakePool({ response: stored({ revision: 3 }) }).pool).save(
      "u1",
      ATTEMPT,
      QV,
      "key-0003",
      input({ expectedRevision: 1 }),
    ),
    (error) =>
      conflict("revision-conflict")(error) && error.currentRevision === 3,
  );
  const withinGrace = attemptRow({
    deadlineAt: new Date(now.getTime() - (SAVE_GRACE_SECONDS - 1) * 1000),
  });
  await new Attempts(fakePool({ attempt: withinGrace }).pool).save(
    "u1",
    ATTEMPT,
    QV,
    "key-0004",
    input(),
  );
  const pastGrace = attemptRow({
    deadlineAt: new Date(now.getTime() - (SAVE_GRACE_SECONDS + 1) * 1000),
  });
  await assert.rejects(
    new Attempts(fakePool({ attempt: pastGrace }).pool).save(
      "u1",
      ATTEMPT,
      QV,
      "key-0005",
      input(),
    ),
    conflict("attempt-expired"),
  );
  await assert.rejects(
    new Attempts(fakePool().pool).save(
      "u1",
      ATTEMPT,
      QV,
      "key-0006",
      input({ selectedOptionId: "z" }),
    ),
    AnswerValidationError,
  );
  for (const options of [{ attempt: null }, { item: false }]) {
    await assert.rejects(
      new Attempts(fakePool(options).pool).save(
        "u1",
        ATTEMPT,
        QV,
        "key-0007",
        input(),
      ),
      AttemptNotFoundError,
    );
  }
});

// ---- HTTP contract ----

let app;
let root;
let attempts;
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
        consume: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      },
      emailSender: { sendVerification: async () => {} },
    },
  });
  app.get(AccessTokens).resolve = async (token) =>
    token === "A".repeat(43)
      ? { userId: "u1", sessionId: "s1", familyId: "f1" }
      : null;
  attempts = app.get(Attempts);
  await app.listen(0, "127.0.0.1");
  root = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
});

after(async () => {
  await app.close();
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const call = (method, path, body, headers = {}, token = "A".repeat(43)) =>
  fetch(`${root}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const summary = attemptRow();
const body = {
  expectedRevision: 0,
  answer: { selectedOptionId: "a" },
  markedForReview: false,
};

test("attempt routes need a bearer token", async () => {
  for (const [method, path] of [
    ["POST", `/tests/${TEST}/attempts`],
    ["GET", `/attempts/${ATTEMPT}`],
    ["PUT", `/attempts/${ATTEMPT}/responses/${QV}`],
  ]) {
    assert.equal(
      (await call(method, path, undefined, {}, null)).status,
      401,
      path,
    );
  }
});

test("start and read return no-store attempt views", async () => {
  attempts.start = async () => ({ attempt: summary, created: true });
  const started = await call("POST", `/tests/${TEST}/attempts`);
  assert.equal(started.status, 201);
  assert.equal(started.headers.get("cache-control"), "no-store");
  assert.equal(
    (await started.json()).data.deadlineAt,
    summary.deadlineAt.toISOString(),
  );
  attempts.start = async () => ({ attempt: summary, created: false });
  assert.equal((await call("POST", `/tests/${TEST}/attempts`)).status, 200);
  assert.equal((await call("POST", "/tests/nope/attempts")).status, 404);
  attempts.start = async () => {
    throw new AttemptNotFoundError();
  };
  assert.equal((await call("POST", `/tests/${TEST}/attempts`)).status, 404);

  attempts.get = async () => ({
    ...summary,
    responses: [
      {
        questionVersionId: QV,
        selectedOptionId: null,
        markedForReview: true,
        revision: 2,
        savedAt: now,
      },
    ],
  });
  const read = await call("GET", `/attempts/${ATTEMPT}`);
  assert.equal(read.headers.get("cache-control"), "no-store");
  const view = (await read.json()).data;
  assert.equal(view.responses[0].answer, null);
  assert.equal(view.responses[0].revision, 2);
  assert.equal((await call("GET", "/attempts/nope")).status, 404);
});

test("saving validates the key and body and maps conflicts", async () => {
  attempts.save = async (_actor, _attempt, _qv, _key, parsed) => ({
    response: {
      questionVersionId: QV,
      selectedOptionId: parsed.selectedOptionId,
      markedForReview: false,
      revision: 1,
      savedAt: now,
    },
    replayed: false,
  });
  const path = `/attempts/${ATTEMPT}/responses/${QV}`;
  const missing = await call("PUT", path, body);
  assert.equal(missing.status, 422);
  assert.deepEqual(
    (await missing.json()).error.details.map((detail) => detail.field),
    ["Idempotency-Key"],
  );
  const key = { "idempotency-key": "key-0001" };
  const ok = await call("PUT", path, body, key);
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).data.answer, { selectedOptionId: "a" });
  assert.equal(
    (await call("PUT", `/attempts/nope/responses/${QV}`, body, key)).status,
    404,
  );

  for (const [error, status, code] of [
    [
      new AttemptConflictError("revision-conflict", 4),
      409,
      "revision-conflict",
    ],
    [new AttemptConflictError("attempt-expired"), 409, "attempt-expired"],
    [new AnswerValidationError(), 422, "validation-error"],
    [new AttemptNotFoundError(), 404, "not-found"],
  ]) {
    attempts.save = async () => {
      throw error;
    };
    const response = await call("PUT", path, body, key);
    assert.equal(response.status, status);
    const payload = (await response.json()).error;
    assert.equal(payload.code, code);
    if (code === "revision-conflict") {
      assert.deepEqual(payload.details, [
        { field: "expectedRevision", issue: "current-4" },
      ]);
    }
  }
  attempts.save = async () => {
    throw new Error("boom");
  };
  assert.equal((await call("PUT", path, body, key)).status, 500);
});
