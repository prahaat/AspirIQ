import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { createApp } from "../dist/main.js";
import { PublicRegistration } from "../dist/features/identity/public-registration.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required for database tests");
if (
  !/^aspiriq_test_[a-z0-9_]+$/.test(new URL(connectionString).pathname.slice(1))
) {
  throw new Error("Database tests require an aspiriq_test_* database");
}

const pool = new pg.Pool({ connectionString });
const run = randomUUID().slice(0, 8);
const RUN = run.toUpperCase();
const outbox = [];
const password = "a long passphrase";
let app;
let root;
let admin;
let publisher;
let author;
let exam;
let topic;
let student;
let other;
let reviewer;
let qpublisher;
const originalAuth = process.env.AUTH_ENABLED;

before(async () => {
  process.env.AUTH_ENABLED = "true";
  app = await createApp({
    logSink: () => {},
    overrides: {
      rateLimiter: {
        consume: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      },
      emailSender: {
        sendVerification: async (message) => outbox.push(message),
      },
    },
  });
  await app.listen(0, "127.0.0.1");
  root = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  admin = await signedIn("admin");
  publisher = await signedIn("publisher");
  await grant(admin.userId, "exam_administrator");
  author = await signedIn("author");
  reviewer = await signedIn("reviewer");
  qpublisher = await signedIn("qpublisher");
  student = await signedIn("student");
  other = await signedIn("other");
  await grant(publisher.userId, "exam_publisher");
  const first = await publishedExam(`AT_${RUN}`);
  exam = first.examId;
  topic = first.topicId;
  await grant(author.userId, "question_author", exam);
  await grant(reviewer.userId, "question_reviewer", exam);
  await grant(qpublisher.userId, "question_publisher", exam);
});

after(async () => {
  try {
    await app.get(PublicRegistration).idle();
    await app.close();
    // Tests, reviews and published versions are permanent, so this run's
    // users, exams, questions and tests stay (named with this run's suffix).
    // Only sessions are removed.
    await pool.query(
      `DELETE FROM auth_session WHERE user_id IN (
         SELECT user_id FROM user_identity WHERE email LIKE $1)`,
      [`%-${run}@example.test`],
    );
  } finally {
    await pool.end();
    if (originalAuth === undefined) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = originalAuth;
  }
});

function call(method, path, token, body, requestId) {
  return fetch(`${root}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(requestId ? { "x-request-id": requestId } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function json(response, status) {
  assert.equal(response.status, status, await response.clone().text());
  return response.status === 204 ? null : (await response.json()).data;
}

/** Registers, verifies and signs in a user; returns its access token. */
async function signedIn(name) {
  const email = `${name}-${run}@example.test`;
  await call("POST", "/auth/register", null, { email });
  await app.get(PublicRegistration).idle();
  await json(
    await call("POST", "/auth/verify-email", null, {
      token: outbox.at(-1).token,
      displayName: name,
      password,
    }),
    200,
  );
  const session = await json(
    await call("POST", "/auth/login", null, { email, password }),
    200,
  );
  const user = await pool.query(
    "SELECT user_id FROM user_identity WHERE email = $1",
    [email],
  );
  return { token: session.accessToken, userId: user.rows[0].user_id };
}

async function grant(userId, roleCode, examId = null) {
  await pool.query(
    `INSERT INTO user_role (user_id, role_id, scope_type, scope_id)
     SELECT $1, id, $3, $2 FROM role WHERE code = $4`,
    [userId, examId, examId ? "exam" : "global", roleCode],
  );
}

const content = {
  stem: "Which particle carries no electric charge?",
  options: [
    { id: "a", text: "Proton" },
    { id: "b", text: "Neutron" },
    { id: "c", text: "Electron" },
  ],
};
const answerKey = { correctOptionId: "b" };

async function publishedExam(code) {
  const created = await json(
    await call("POST", "/admin/exams", admin.token, {
      code,
      title: code,
      locale: "en-IN",
    }),
    201,
  );
  const base = `/admin/exams/${created.examId}/versions/1`;
  await json(
    await call("PATCH", base, admin.token, {
      config: { questionTypes: ["single-choice"] },
    }),
    200,
  );
  const s = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      nodeType: "subject",
      code: "PHY",
      name: "Physics",
    }),
    201,
  );
  const c = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      parentId: s.id,
      nodeType: "chapter",
      code: "PHY.ATOM",
      name: "Atoms",
    }),
    201,
  );
  const t = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      parentId: c.id,
      nodeType: "topic",
      code: "PHY.ATOM.PART",
      name: "Subatomic particles",
    }),
    201,
  );
  await json(await call("POST", `${base}/publish`, publisher.token), 200);
  return { examId: created.examId, subjectId: s.id, topicId: t.id };
}

let sequence = 0;
async function draft(token = author.token) {
  sequence += 1;
  return json(
    await call("POST", "/admin/questions", token, {
      examId: exam,
      stableCode: `AT.${sequence}`,
      content,
      answerKey,
      topicNodeId: topic,
    }),
    201,
  );
}

const step = (token, question, name, body) =>
  call("POST", `/admin/questions/${question.id}/${name}`, token, body);

/** Drafts a question and takes it through review to publication. */
async function publishedQuestion() {
  const question = await draft();
  await json(
    await step(author.token, question, "submit", { revision: 1 }),
    200,
  );
  await json(
    await step(reviewer.token, question, "reviews", {
      revision: 1,
      decision: "approved",
      reason: "Checked",
    }),
    201,
  );
  await json(await step(qpublisher.token, question, "publish"), 200);
  return question;
}

const settings = (overrides = {}) => ({
  title: "Physics drill",
  mode: "subject",
  durationSeconds: 600,
  marksCorrect: 4,
  marksIncorrect: 1,
  sections: [{ subjectCode: "PHY", questionCount: 3 }],
  ...overrides,
});

let templateSequence = 0;
async function publishedTemplate(overrides = {}) {
  templateSequence += 1;
  const template = await json(
    await call("POST", "/admin/test-templates", admin.token, {
      examId: exam,
      code: `T${templateSequence}`,
      ...settings(overrides),
    }),
    201,
  );
  return json(
    await call(
      "POST",
      `/admin/test-templates/${template.id}/publish`,
      publisher.token,
    ),
    200,
  );
}

let questions;
let template;

async function newTest(token = student.token) {
  return json(
    await call("POST", "/tests", token, { templateId: template.id }),
    201,
  );
}

function save(token, attemptId, questionVersionId, key, body) {
  return fetch(`${root}/attempts/${attemptId}/responses/${questionVersionId}`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(key ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });
}

const answer = (
  expectedRevision,
  selectedOptionId,
  markedForReview = false,
) => ({
  expectedRevision,
  answer: selectedOptionId === null ? null : { selectedOptionId },
  markedForReview,
});

test("an attempt starts once, then resumes with the same deadline", async () => {
  questions = [];
  for (let index = 0; index < 2; index += 1) {
    questions.push(await publishedQuestion());
  }
  template = await publishedTemplate({
    sections: [{ subjectCode: "PHY", questionCount: 2 }],
  });
  const generated = await newTest();
  const started = await call(
    "POST",
    `/tests/${generated.testId}/attempts`,
    student.token,
  );
  assert.equal(started.headers.get("cache-control"), "no-store");
  const attempt = await json(started, 201);
  assert.equal(attempt.status, "in_progress");
  const window = Date.parse(attempt.deadlineAt) - Date.parse(attempt.startedAt);
  assert.equal(window, 600 * 1000);

  const resumed = await json(
    await call("POST", `/tests/${generated.testId}/attempts`, student.token),
    200,
  );
  assert.equal(resumed.attemptId, attempt.attemptId);
  assert.equal(resumed.deadlineAt, attempt.deadlineAt);

  // Other people cannot start or read it.
  assert.equal(
    (await call("POST", `/tests/${generated.testId}/attempts`, other.token))
      .status,
    404,
  );
  assert.equal(
    (await call("GET", `/attempts/${attempt.attemptId}`, other.token)).status,
    404,
  );
  const audit = await pool.query(
    "SELECT count(*)::int AS n FROM audit_event WHERE action = 'attempt.started' AND resource_id = $1",
    [attempt.attemptId],
  );
  assert.equal(audit.rows[0].n, 1);
  await assert.rejects(
    pool.query(
      "UPDATE attempt SET deadline_at = deadline_at + interval '1 hour' WHERE id = $1",
      [attempt.attemptId],
    ),
    { code: "23514" },
  );
});

test("answers save idempotently and stale revisions never overwrite", async () => {
  const generated = await newTest();
  const attempt = await json(
    await call("POST", `/tests/${generated.testId}/attempts`, student.token),
    201,
  );
  const testView = await json(
    await call("GET", `/tests/${generated.testId}`, student.token),
    200,
  );
  const [first, second] = testView.items.map((item) => item.questionVersionId);

  const saved = await json(
    await save(
      student.token,
      attempt.attemptId,
      first,
      `k1-${run}`,
      answer(0, "a"),
    ),
    200,
  );
  assert.equal(saved.revision, 1);
  assert.equal(saved.replayed, false);
  assert.deepEqual(saved.answer, { selectedOptionId: "a" });

  // The same retry returns the stored answer without a new revision.
  const retry = await json(
    await save(
      student.token,
      attempt.attemptId,
      first,
      `k1-${run}`,
      answer(0, "a"),
    ),
    200,
  );
  assert.equal(retry.revision, 1);
  assert.equal(retry.replayed, true);

  // The same key with a different body is refused.
  const reused = await save(
    student.token,
    attempt.attemptId,
    first,
    `k1-${run}`,
    answer(0, "b"),
  );
  assert.equal(reused.status, 409);
  assert.equal((await reused.json()).error.code, "idempotency-key-reused");

  const changed = await json(
    await save(
      student.token,
      attempt.attemptId,
      first,
      `k2-${run}`,
      answer(1, "b", true),
    ),
    200,
  );
  assert.equal(changed.revision, 2);

  // A device still on revision 1 is told the current revision.
  const stale = await save(
    student.token,
    attempt.attemptId,
    first,
    `k3-${run}`,
    answer(1, "c"),
  );
  assert.equal(stale.status, 409);
  const error = (await stale.json()).error;
  assert.equal(error.code, "revision-conflict");
  assert.deepEqual(error.details, [
    { field: "expectedRevision", issue: "current-2" },
  ]);

  // Clearing an answer is a save too; unknown options and questions fail.
  await json(
    await save(
      student.token,
      attempt.attemptId,
      second,
      `k4-${run}`,
      answer(0, null, true),
    ),
    200,
  );
  const badOption = await save(
    student.token,
    attempt.attemptId,
    second,
    `k5-${run}`,
    answer(1, "zz"),
  );
  assert.equal(badOption.status, 422);
  assert.equal(
    (
      await save(
        student.token,
        attempt.attemptId,
        randomUUID(),
        `k6-${run}`,
        answer(0, "a"),
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await save(
        other.token,
        attempt.attemptId,
        first,
        `k7-${run}`,
        answer(2, "a"),
      )
    ).status,
    404,
  );
  assert.equal(
    (await save(student.token, attempt.attemptId, first, null, answer(2, "a")))
      .status,
    422,
  );

  // After a network drop the student reloads and gets everything back.
  const restored = await json(
    await call("GET", `/attempts/${attempt.attemptId}`, student.token),
    200,
  );
  const byQuestion = Object.fromEntries(
    restored.responses.map((response) => [
      response.questionVersionId,
      response,
    ]),
  );
  assert.deepEqual(byQuestion[first].answer, { selectedOptionId: "b" });
  assert.equal(byQuestion[first].markedForReview, true);
  assert.equal(byQuestion[first].revision, 2);
  assert.equal(byQuestion[second].answer, null);
  assert.equal(byQuestion[second].markedForReview, true);

  await assert.rejects(
    pool.query("DELETE FROM attempt_response WHERE attempt_id = $1", [
      attempt.attemptId,
    ]),
    { code: "23514" },
  );
});

test("the server deadline closes the attempt", async () => {
  const generated = await newTest();
  const testView = await json(
    await call("GET", `/tests/${generated.testId}`, student.token),
    200,
  );
  // Simulate an attempt whose time ran out (past the grace period).
  const inserted = await pool.query(
    `INSERT INTO attempt (test_id, user_id, started_at, deadline_at)
     VALUES ($1, $2, clock_timestamp() - interval '20 minutes',
             clock_timestamp() - interval '1 minute')
     RETURNING id`,
    [generated.testId, student.userId],
  );
  const attemptId = inserted.rows[0].id;
  const state = await json(
    await call("GET", `/attempts/${attemptId}`, student.token),
    200,
  );
  assert.equal(state.status, "expired");
  const late = await save(
    student.token,
    attemptId,
    testView.items[0].questionVersionId,
    `late-${run}`,
    answer(0, "a"),
  );
  assert.equal(late.status, 409);
  assert.equal((await late.json()).error.code, "attempt-expired");
  // The database refuses it too.
  await assert.rejects(
    pool.query(
      `INSERT INTO attempt_response (attempt_id, test_id, question_version_id,
         selected_option_id, revision, idempotency_key, request_hash)
       VALUES ($1, $2, $3, 'a', 1, 'direct-key', repeat('0', 64))`,
      [attemptId, generated.testId, testView.items[0].questionVersionId],
    ),
    { code: "23514" },
  );
  // An attempt cannot belong to someone other than the test's owner.
  const otherTest = await newTest();
  await assert.rejects(
    pool.query(
      `INSERT INTO attempt (test_id, user_id, deadline_at)
       VALUES ($1, $2, clock_timestamp() + interval '1 hour')`,
      [otherTest.testId, other.userId],
    ),
    { code: "23503" },
  );
});
