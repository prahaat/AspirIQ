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
  const first = await publishedExam(`SC_${RUN}`);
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
      stableCode: `SC.${sequence}`,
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

const submit = (token, attemptId) =>
  call("POST", `/attempts/${attemptId}/submit`, token);

test("a submitted attempt is scored once from the snapshot", async () => {
  questions = [];
  for (let index = 0; index < 3; index += 1) {
    questions.push(await publishedQuestion());
  }
  template = await publishedTemplate({
    sections: [{ subjectCode: "PHY", questionCount: 3 }],
  });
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

  // Nothing to score or review while the attempt is open.
  for (const path of ["result", "review"]) {
    const early = await call(
      "GET",
      `/attempts/${attempt.attemptId}/${path}`,
      student.token,
    );
    assert.equal(early.status, 409);
    assert.equal((await early.json()).error.code, "attempt-in-progress");
  }

  await json(
    await save(
      student.token,
      attempt.attemptId,
      first,
      `s1-${run}`,
      answer(0, "b"),
    ),
    200,
  );
  await json(
    await save(
      student.token,
      attempt.attemptId,
      second,
      `s2-${run}`,
      answer(0, "a"),
    ),
    200,
  );

  const response = await submit(student.token, attempt.attemptId);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await json(response, 200);
  assert.equal(result.replayed, false);
  assert.equal(result.score, 3);
  assert.equal(result.maxScore, 12);
  assert.equal(result.correctCount, 1);
  assert.equal(result.incorrectCount, 1);
  assert.equal(result.skippedCount, 1);
  assert.equal(result.accuracyPercent, 50);
  assert.equal(result.submitReason, "student");
  assert.equal(result.scoringVersion, "single-choice-v1");
  assert.deepEqual(result.sections, [
    {
      sectionCode: "PHY",
      score: 3,
      maxScore: 12,
      correctCount: 1,
      incorrectCount: 1,
      skippedCount: 1,
      accuracyPercent: 50,
    },
  ]);
  assert.ok(result.timeTakenSeconds >= 0 && result.timeTakenSeconds <= 600);

  // Submitting again returns the same stored result.
  const again = await json(await submit(student.token, attempt.attemptId), 200);
  assert.equal(again.replayed, true);
  assert.equal(again.scoredAt, result.scoredAt);
  const read = await json(
    await call("GET", `/attempts/${attempt.attemptId}/result`, student.token),
    200,
  );
  assert.equal(read.score, 3);
  const state = await json(
    await call("GET", `/attempts/${attempt.attemptId}`, student.token),
    200,
  );
  assert.equal(state.status, "submitted");

  // Answers are frozen once submitted.
  const late = await save(
    student.token,
    attempt.attemptId,
    first,
    `s3-${run}`,
    answer(1, "a"),
  );
  assert.equal(late.status, 409);
  assert.equal((await late.json()).error.code, "attempt-submitted");

  // Review shows the keys only now, and only to the owner.
  const review = await json(
    await call("GET", `/attempts/${attempt.attemptId}/review`, student.token),
    200,
  );
  assert.deepEqual(
    review.items.map((item) => [
      item.outcome,
      item.awarded,
      item.correctOptionId,
    ]),
    testView.items.map((item) =>
      item.questionVersionId === first
        ? ["correct", 4, "b"]
        : item.questionVersionId === second
          ? ["incorrect", -1, "b"]
          : ["skipped", 0, "b"],
    ),
  );
  for (const path of ["result", "review"]) {
    assert.equal(
      (await call("GET", `/attempts/${attempt.attemptId}/${path}`, other.token))
        .status,
      404,
    );
  }
  assert.equal((await submit(other.token, attempt.attemptId)).status, 404);

  // Results and submitted attempts cannot change.
  await assert.rejects(
    pool.query("UPDATE attempt_result SET score = 12 WHERE attempt_id = $1", [
      attempt.attemptId,
    ]),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query(
      "UPDATE attempt_item_score SET awarded = 4 WHERE attempt_id = $1",
      [attempt.attemptId],
    ),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query("UPDATE attempt SET submit_reason = 'expired' WHERE id = $1", [
      attempt.attemptId,
    ]),
    { code: "23514" },
  );
  const audit = await pool.query(
    "SELECT details_json FROM audit_event WHERE action = 'attempt.submitted' AND resource_id = $1",
    [attempt.attemptId],
  );
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].details_json.score, 3);
});

test("opening the result of an expired attempt submits it", async () => {
  const generated = await newTest();
  const inserted = await pool.query(
    `INSERT INTO attempt (test_id, user_id, started_at, deadline_at)
     VALUES ($1, $2, clock_timestamp() - interval '20 minutes',
             clock_timestamp() - interval '10 minutes')
     RETURNING id`,
    [generated.testId, student.userId],
  );
  const attemptId = inserted.rows[0].id;
  const result = await json(
    await call("GET", `/attempts/${attemptId}/result`, student.token),
    200,
  );
  assert.equal(result.submitReason, "expired");
  assert.equal(result.score, 0);
  assert.equal(result.skippedCount, 3);
  assert.equal(result.accuracyPercent, null);
  // Time taken stops at the deadline.
  assert.equal(result.timeTakenSeconds, 600);
  const again = await json(await submit(student.token, attemptId), 200);
  assert.equal(again.replayed, true);
  assert.equal(again.submitReason, "expired");
});
