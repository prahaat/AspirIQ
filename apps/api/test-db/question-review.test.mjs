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
let outsider;
let exam;
let topic;
let reviewer;
let qpublisher;
let dual;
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
  outsider = await signedIn("outsider");
  reviewer = await signedIn("reviewer");
  qpublisher = await signedIn("qpublisher");
  dual = await signedIn("dual");
  await grant(publisher.userId, "exam_publisher");
  const first = await publishedExam(`QB_${RUN}`);
  exam = first.examId;
  topic = first.topicId;
  await grant(author.userId, "question_author", exam);
  await grant(reviewer.userId, "question_reviewer", exam);
  await grant(qpublisher.userId, "question_publisher", exam);
  await grant(dual.userId, "question_author", exam);
  await grant(dual.userId, "question_reviewer", exam);
});

after(async () => {
  try {
    await app.get(PublicRegistration).idle();
    await app.close();
    // Reviews and published versions are permanent, so this run's users,
    // exams and questions stay (all named with this run's suffix). Only
    // sessions are removed.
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
      stableCode: `WF.${sequence}`,
      content,
      answerKey,
      topicNodeId: topic,
    }),
    201,
  );
}

const act = (token, question, step, body) =>
  call("POST", `/admin/questions/${question.id}/${step}`, token, body);

test("a question goes draft -> review -> approved -> published -> retired", async () => {
  const question = await draft();
  assert.equal(
    (await act(author.token, question, "submit", { revision: 2 })).status,
    409,
  );
  const submitted = await json(
    await act(author.token, question, "submit", { revision: 1 }),
    200,
  );
  assert.equal(submitted.status, "in_review");

  // In review, content and key are frozen, by the API and by the database.
  const edit = await call(
    "PATCH",
    `/admin/questions/${question.id}/draft`,
    author.token,
    { revision: 1, content, answerKey },
  );
  assert.equal(edit.status, 409);
  assert.deepEqual((await edit.json()).error.details, [
    { field: "status", issue: "in_review" },
  ]);
  await assert.rejects(
    pool.query("UPDATE question_version SET stem = 'changed' WHERE id = $1", [
      question.versionId,
    ]),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query(
      `UPDATE question_answer_key SET answer_json = '{"correctOptionId":"a"}'
       WHERE question_version_id = $1`,
      [question.versionId],
    ),
    { code: "23514" },
  );

  // The author cannot approve; a reviewer can, and the queue shows it first.
  assert.equal(
    (
      await act(author.token, question, "reviews", {
        revision: 1,
        decision: "approved",
        reason: "Mine",
      })
    ).status,
    404,
  );
  const queue = await json(
    await call(
      "GET",
      `/admin/questions?examId=${exam}&status=in_review`,
      reviewer.token,
    ),
    200,
  );
  assert.ok(queue.some((row) => row.id === question.id));
  const forReview = await json(
    await call("GET", `/admin/questions/${question.id}`, reviewer.token),
    200,
  );
  assert.deepEqual(forReview.answerKey, answerKey);
  const approved = await json(
    await act(reviewer.token, question, "reviews", {
      revision: 1,
      decision: "approved",
      reason: "Correct and clear",
    }),
    201,
  );
  assert.equal(approved.status, "approved");

  assert.equal((await act(reviewer.token, question, "publish")).status, 404);
  const published = await json(
    await act(qpublisher.token, question, "publish"),
    200,
  );
  assert.equal(published.status, "published");
  assert.equal((await act(author.token, question, "withdraw")).status, 409);
  await assert.rejects(
    pool.query("UPDATE question_version SET status = 'draft' WHERE id = $1", [
      question.versionId,
    ]),
    { code: "23514" },
  );
  const retired = await json(
    await act(qpublisher.token, question, "retire"),
    200,
  );
  assert.equal(retired.status, "retired");

  const history = await json(
    await call("GET", `/admin/questions/${question.id}/reviews`, author.token),
    200,
  );
  assert.deepEqual(
    history.map((row) => [row.decision, row.reviewerId]),
    [["approved", reviewer.userId]],
  );
  const audit = await pool.query(
    "SELECT action, actor_user_id FROM audit_event WHERE resource_id = $1 ORDER BY occurred_at",
    [question.versionId],
  );
  assert.deepEqual(
    audit.rows.map((row) => row.action),
    [
      "question.draft.created",
      "question.submitted",
      "question.approved",
      "question.published",
      "question.retired",
    ],
  );
  assert.equal(audit.rows[2].actor_user_id, reviewer.userId);
  assert.doesNotMatch(
    JSON.stringify(
      (
        await pool.query(
          "SELECT details_json FROM audit_event WHERE resource_id = $1",
          [question.versionId],
        )
      ).rows,
    ),
    /Correct and clear|correctOptionId/,
  );
});

test("rejection returns the draft for edits and keeps the review", async () => {
  const question = await draft();
  await json(await act(author.token, question, "submit", { revision: 1 }), 200);
  const rejected = await json(
    await act(reviewer.token, question, "reviews", {
      revision: 1,
      decision: "rejected",
      reason: "Option B needs a unit",
    }),
    201,
  );
  assert.equal(rejected.status, "draft");
  const edited = await json(
    await call("PATCH", `/admin/questions/${question.id}/draft`, author.token, {
      revision: 1,
      content: { ...content, stem: "Which particle is electrically neutral?" },
      answerKey,
    }),
    200,
  );
  assert.equal(edited.revision, 2);
  await json(await act(author.token, question, "submit", { revision: 2 }), 200);
  // A stale review of revision 1 is refused.
  const stale = await act(reviewer.token, question, "reviews", {
    revision: 1,
    decision: "approved",
    reason: "ok",
  });
  assert.equal((await stale.json()).error.code, "revision-conflict");
  const history = await json(
    await call(
      "GET",
      `/admin/questions/${question.id}/reviews`,
      reviewer.token,
    ),
    200,
  );
  assert.deepEqual(
    history.map((row) => [row.decision, row.revision, row.reason]),
    [["rejected", 1, "Option B needs a unit"]],
  );
  await assert.rejects(
    pool.query("DELETE FROM question_review WHERE id = $1", [history[0].id]),
    { code: "23514" },
  );
});

test("someone who wrote or edited a question cannot review it", async () => {
  const own = await draft(dual.token);
  await json(await act(dual.token, own, "submit", { revision: 1 }), 200);
  const self = await act(dual.token, own, "reviews", {
    revision: 1,
    decision: "approved",
    reason: "Looks fine",
  });
  assert.equal(self.status, 409);
  assert.equal((await self.json()).error.code, "self-review");

  const edited = await draft();
  await json(
    await call("PATCH", `/admin/questions/${edited.id}/draft`, dual.token, {
      revision: 1,
      content,
      answerKey,
    }),
    200,
  );
  await json(await act(author.token, edited, "submit", { revision: 2 }), 200);
  assert.equal(
    (
      await (
        await act(dual.token, edited, "reviews", {
          revision: 2,
          decision: "approved",
          reason: "ok",
        })
      ).json()
    ).error.code,
    "self-review",
  );
  // An independent reviewer can still approve it.
  await json(
    await act(reviewer.token, edited, "reviews", {
      revision: 2,
      decision: "approved",
      reason: "Independent check",
    }),
    201,
  );
  // Withdrawing an approved question sends it back to draft.
  const withdrawn = await json(
    await act(author.token, edited, "withdraw"),
    200,
  );
  assert.equal(withdrawn.status, "draft");
});

test("people without the step's grant see nothing", async () => {
  const question = await draft();
  for (const step of ["submit", "publish", "retire", "withdraw"]) {
    assert.equal(
      (
        await act(
          outsider.token,
          question,
          step,
          step === "submit" ? { revision: 1 } : undefined,
        )
      ).status,
      404,
    );
  }
  assert.equal(
    (
      await call(
        "GET",
        `/admin/questions/${question.id}/reviews`,
        outsider.token,
      )
    ).status,
    404,
  );
});
