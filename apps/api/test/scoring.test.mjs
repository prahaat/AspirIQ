import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import {
  AttemptConflictError,
  AttemptNotFoundError,
  SAVE_GRACE_SECONDS,
} from "../dist/features/test-delivery/attempts.js";
import {
  Results,
  timeTakenSeconds,
} from "../dist/features/test-delivery/results.js";
import {
  accuracyPercent,
  SCORING_VERSION,
  scoreAttempt,
} from "../dist/features/test-delivery/scoring.js";

const ATTEMPT = "7b195a1e-1b14-413d-99dc-7a8be66731ce";
const TEST = "ec57a19a-29ba-4c49-9ce7-a6f35af11877";
const now = new Date("2026-12-20T10:00:00Z");

const item = (position, sectionCode, overrides = {}) => ({
  position,
  questionVersionId: `q${position}`,
  sectionCode,
  marks: 4,
  negativeMarks: 1,
  correctOptionId: "b",
  ...overrides,
});

// ---- Scorer ----

test("accuracy rounds half up to a whole percent", () => {
  assert.equal(accuracyPercent(0, 0), null);
  assert.equal(accuracyPercent(1, 2), 50);
  assert.equal(accuracyPercent(1, 3), 33);
  assert.equal(accuracyPercent(2, 3), 67);
  assert.equal(accuracyPercent(1, 8), 13); // 12.5 rounds up
  assert.equal(accuracyPercent(3, 8), 38); // 37.5 rounds up
  assert.equal(accuracyPercent(5, 5), 100);
});

test("the scorer awards marks, deducts negatives and breaks down by section", () => {
  const items = [
    item(3, "CHE"),
    item(1, "PHY"),
    item(2, "PHY", { marks: 2, negativeMarks: 0 }),
    item(4, "CHE"),
  ];
  const result = scoreAttempt(
    items,
    new Map([
      ["q1", "b"],
      ["q2", "a"],
      ["q3", "a"],
      ["q4", null],
    ]),
  );
  assert.equal(result.scoringVersion, SCORING_VERSION);
  assert.equal(result.score, 4 + 0 - 1 + 0);
  assert.equal(result.maxScore, 14);
  assert.equal(result.correctCount, 1);
  assert.equal(result.incorrectCount, 2);
  assert.equal(result.skippedCount, 1);
  assert.equal(result.accuracyPercent, 33);
  assert.deepEqual(
    result.items.map((entry) => [entry.position, entry.outcome, entry.awarded]),
    [
      [1, "correct", 4],
      [2, "incorrect", 0],
      [3, "incorrect", -1],
      [4, "skipped", 0],
    ],
  );
  assert.deepEqual(result.sections, [
    {
      sectionCode: "PHY",
      score: 4,
      maxScore: 6,
      correctCount: 1,
      incorrectCount: 1,
      skippedCount: 0,
      accuracyPercent: 50,
    },
    {
      sectionCode: "CHE",
      score: -1,
      maxScore: 8,
      correctCount: 0,
      incorrectCount: 1,
      skippedCount: 1,
      accuracyPercent: 0,
    },
  ]);
  // Unanswered questions (no saved response) are skipped.
  const blank = scoreAttempt(items, new Map());
  assert.equal(blank.skippedCount, 4);
  assert.equal(blank.accuracyPercent, null);
  // Same input, same output.
  assert.deepEqual(
    scoreAttempt(items, new Map([["q1", "b"]])),
    scoreAttempt(items, new Map([["q1", "b"]])),
  );
});

test("time taken stops at the deadline", () => {
  const start = new Date(0);
  const deadline = new Date(600_000);
  assert.equal(timeTakenSeconds(start, deadline, new Date(125_900)), 125);
  assert.equal(timeTakenSeconds(start, deadline, new Date(900_000)), 600);
  assert.equal(timeTakenSeconds(new Date(10), deadline, new Date(0)), 0);
});

// ---- Results service ----

const attemptRow = (overrides = {}) => ({
  attemptId: ATTEMPT,
  testId: TEST,
  status: "in_progress",
  startedAt: new Date(now.getTime() - 60_000),
  deadlineAt: new Date(now.getTime() + 60_000),
  serverTime: now,
  ...overrides,
});

const storedResult = {
  attemptId: ATTEMPT,
  testId: TEST,
  scoringVersion: SCORING_VERSION,
  score: 3,
  maxScore: 8,
  correctCount: 1,
  incorrectCount: 1,
  skippedCount: 0,
  accuracyPercent: 50,
  timeTakenSeconds: 60,
  sections: [],
  submittedAt: now,
  submitReason: "student",
  scoredAt: now,
};

function fakePool({
  attempt = attemptRow(),
  keys = [item(1, "PHY"), item(2, "PHY")],
  questionCount = 2,
  result = true,
  reviewStatus = "submitted",
} = {}) {
  const calls = [];
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    if (/FROM attempt a\s+WHERE a.id = \$1 AND a.user_id/.test(sql))
      return { rows: attempt ? [attempt] : [] };
    if (/JOIN attempt_result r/.test(sql))
      return { rows: result ? [storedResult] : [] };
    if (/FROM test WHERE id = \$1/.test(sql))
      return { rows: [{ examId: "e1", questionCount }] };
    if (
      /JOIN question_answer_key k ON k.question_version_id = i.question_version_id/.test(
        sql,
      )
    )
      return { rows: keys };
    if (/FROM attempt_response WHERE attempt_id/.test(sql))
      return {
        rows: [
          { questionVersionId: "q1", selectedOptionId: "b" },
          { questionVersionId: "q2", selectedOptionId: "a" },
        ],
      };
    if (/UPDATE attempt\s+SET status = 'submitted'/.test(sql))
      return { rows: [{ submittedAt: now }] };
    if (/SELECT status FROM attempt/.test(sql))
      return { rows: reviewStatus ? [{ status: reviewStatus }] : [] };
    if (/FROM attempt_item_score s/.test(sql))
      return { rows: [{ position: 1, outcome: "correct" }] };
    return { rowCount: 1, rows: [] };
  };
  return {
    calls,
    pool: { connect: async () => ({ query: run, release() {} }), query: run },
  };
}

test("submit scores once inside the transaction and audits", async () => {
  const fake = fakePool();
  const submitted = await new Results(fake.pool).submit("u1", ATTEMPT);
  assert.equal(submitted.replayed, false);
  const insert = fake.calls.find((call) =>
    /INSERT INTO attempt_result/.test(call.sql),
  );
  assert.deepEqual(insert.params.slice(1, 9), [
    SCORING_VERSION,
    3,
    8,
    1,
    1,
    0,
    50,
    60,
  ]);
  const reason = fake.calls.find((call) =>
    /SET status = 'submitted'/.test(call.sql),
  );
  assert.equal(reason.params[1], "student");
  const items = fake.calls.find((call) =>
    /INSERT INTO attempt_item_score/.test(call.sql),
  );
  assert.deepEqual(items.params[4], ["correct", "incorrect"]);
  const audit = fake.calls.find((call) =>
    /INSERT INTO audit_event/.test(call.sql),
  );
  assert.equal(audit.params[1], "attempt.submitted");

  const replay = fakePool({ attempt: attemptRow({ status: "submitted" }) });
  const again = await new Results(replay.pool).submit("u1", ATTEMPT);
  assert.equal(again.replayed, true);
  assert.ok(
    !replay.calls.some((call) => /INSERT INTO attempt_result/.test(call.sql)),
  );

  const late = fakePool({
    attempt: attemptRow({
      deadlineAt: new Date(now.getTime() - (SAVE_GRACE_SECONDS + 1) * 1000),
    }),
  });
  await new Results(late.pool).submit("u1", ATTEMPT);
  assert.equal(
    late.calls.find((call) => /SET status = 'submitted'/.test(call.sql))
      .params[1],
    "expired",
  );
});

test("submit refuses missing keys, unknown attempts and lost results", async () => {
  await assert.rejects(
    new Results(fakePool({ questionCount: 3 }).pool).submit("u1", ATTEMPT),
    /Answer keys are missing/,
  );
  await assert.rejects(
    new Results(
      fakePool({
        keys: [item(1, "PHY", { correctOptionId: null }), item(2, "PHY")],
      }).pool,
    ).submit("u1", ATTEMPT),
    /Answer keys are missing/,
  );
  await assert.rejects(
    new Results(fakePool({ attempt: null }).pool).submit("u2", ATTEMPT),
    AttemptNotFoundError,
  );
  await assert.rejects(
    new Results(
      fakePool({ attempt: attemptRow({ status: "submitted" }), result: false })
        .pool,
    ).submit("u1", ATTEMPT),
    /has no result/,
  );
});

test("result submits expired attempts and refuses open ones", async () => {
  const open = new Results(fakePool().pool);
  await assert.rejects(
    open.result("u1", ATTEMPT),
    (error) =>
      error instanceof AttemptConflictError &&
      error.reason === "attempt-in-progress",
  );
  const done = await new Results(
    fakePool({ attempt: attemptRow({ status: "submitted" }) }).pool,
  ).result("u1", ATTEMPT);
  assert.equal(done.score, 3);
  const expired = fakePool({
    attempt: attemptRow({ deadlineAt: new Date(now.getTime() - 3_600_000) }),
  });
  await new Results(expired.pool).result("u1", ATTEMPT);
  assert.ok(
    expired.calls.some((call) => /INSERT INTO attempt_result/.test(call.sql)),
  );
});

test("review needs a submitted attempt of your own", async () => {
  const items = await new Results(fakePool().pool).review("u1", ATTEMPT);
  assert.equal(items.length, 1);
  await assert.rejects(
    new Results(fakePool({ reviewStatus: "in_progress" }).pool).review(
      "u1",
      ATTEMPT,
    ),
    (error) => error.reason === "attempt-in-progress",
  );
  await assert.rejects(
    new Results(fakePool({ reviewStatus: null }).pool).review("u2", ATTEMPT),
    AttemptNotFoundError,
  );
});

// ---- HTTP contract ----

let app;
let root;
let results;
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
  results = app.get(Results);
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

const call = (method, path, token = "A".repeat(43)) =>
  fetch(`${root}${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

test("result routes need a bearer token", async () => {
  for (const [method, path] of [
    ["POST", `/attempts/${ATTEMPT}/submit`],
    ["GET", `/attempts/${ATTEMPT}/result`],
    ["GET", `/attempts/${ATTEMPT}/review`],
  ]) {
    assert.equal((await call(method, path, null)).status, 401, path);
  }
});

test("submit, result and review return no-store views", async () => {
  const sections = [
    {
      sectionCode: "PHY",
      score: 3,
      maxScore: 8,
      correctCount: 1,
      incorrectCount: 1,
      skippedCount: 0,
      accuracyPercent: 50,
      extra: "dropped",
    },
  ];
  results.submit = async () => ({
    result: { ...storedResult, sections },
    replayed: false,
  });
  const submitted = await call("POST", `/attempts/${ATTEMPT}/submit`);
  assert.equal(submitted.status, 200);
  assert.equal(submitted.headers.get("cache-control"), "no-store");
  const body = (await submitted.json()).data;
  assert.equal(body.score, 3);
  assert.equal(body.replayed, false);
  assert.equal("extra" in body.sections[0], false);
  assert.equal((await call("POST", "/attempts/nope/submit")).status, 404);

  results.result = async () => storedResult;
  assert.equal(
    (await (await call("GET", `/attempts/${ATTEMPT}/result`)).json()).data
      .submitReason,
    "student",
  );
  assert.equal((await call("GET", "/attempts/nope/result")).status, 404);
  results.result = async () => {
    throw new AttemptConflictError("attempt-in-progress");
  };
  const open = await call("GET", `/attempts/${ATTEMPT}/result`);
  assert.equal(open.status, 409);
  assert.equal((await open.json()).error.code, "attempt-in-progress");

  results.review = async () => [
    {
      position: 1,
      questionVersionId: "q1",
      sectionCode: "PHY",
      marks: 4,
      negativeMarks: 1,
      stem: "Stem",
      options: [{ id: "a", text: "A", hidden: true }],
      selectedOptionId: "a",
      correctOptionId: "b",
      outcome: "incorrect",
      awarded: -1,
    },
  ];
  const review = await call("GET", `/attempts/${ATTEMPT}/review`);
  assert.equal(review.headers.get("cache-control"), "no-store");
  const reviewed = (await review.json()).data;
  assert.equal(reviewed.items[0].correctOptionId, "b");
  assert.deepEqual(reviewed.items[0].options, [{ id: "a", text: "A" }]);
  assert.equal((await call("GET", "/attempts/nope/review")).status, 404);
  results.review = async () => {
    throw new AttemptNotFoundError();
  };
  assert.equal((await call("GET", `/attempts/${ATTEMPT}/review`)).status, 404);
});
