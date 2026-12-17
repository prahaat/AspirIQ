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

// Published exams and audit rows are immutable, so they are left behind with
// this run's suffix. Questions and users are removed.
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
let subject;
let otherTopic;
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
  await grant(publisher.userId, "exam_publisher");
  const first = await publishedExam(`QB_${RUN}`);
  const second = await publishedExam(`QB_OTHER_${RUN}`);
  exam = first.examId;
  topic = first.topicId;
  subject = first.subjectId;
  otherTopic = second.topicId;
  await grant(author.userId, "question_author", exam);
});

after(async () => {
  try {
    await app.get(PublicRegistration).idle();
    await app.close();
    const users = await pool.query(
      "SELECT user_id FROM user_identity WHERE email LIKE $1",
      [`%-${run}@example.test`],
    );
    const ids = users.rows.map((row) => row.user_id);
    for (const sql of [
      "DELETE FROM question_answer_key WHERE question_version_id IN (SELECT v.id FROM question_version v JOIN question q ON q.id = v.question_id WHERE q.exam_id = $1)",
      "DELETE FROM question_version WHERE question_id IN (SELECT id FROM question WHERE exam_id = $1)",
      "DELETE FROM question WHERE exam_id = $1",
    ]) {
      if (exam) await pool.query(sql, [exam]);
    }
    for (const sql of [
      "DELETE FROM auth_session WHERE user_id = ANY($1::uuid[])",
      "DELETE FROM user_role WHERE user_id = ANY($1::uuid[])",
      "DELETE FROM password_credential WHERE user_id = ANY($1::uuid[])",
      "DELETE FROM email_verification_challenge WHERE identity_id IN (SELECT id FROM user_identity WHERE user_id = ANY($1::uuid[]))",
      "DELETE FROM user_identity WHERE user_id = ANY($1::uuid[])",
      "DELETE FROM app_user WHERE id = ANY($1::uuid[])",
    ]) {
      await pool.query(sql, [ids]);
    }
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

const create = (token, body) =>
  call("POST", "/admin/questions", token, {
    examId: exam,
    content,
    answerKey,
    ...body,
  });

test("an author creates, reads, lists and edits a mapped draft", async () => {
  const created = await json(
    await create(author.token, { stableCode: "Q.0001", topicNodeId: topic }),
    201,
  );
  assert.equal(created.revision, 1);
  assert.equal(created.topicNodeId, topic);
  assert.deepEqual(created.answerKey, answerKey);
  assert.equal(
    (await create(author.token, { stableCode: "Q.0001" })).status,
    409,
  );

  const read = await json(
    await call("GET", `/admin/questions/${created.id}`, author.token),
    200,
  );
  assert.deepEqual(read.content, content);

  const updated = await json(
    await call("PATCH", `/admin/questions/${created.id}/draft`, author.token, {
      revision: 1,
      content: { ...content, stem: "Which particle is neutral?" },
      answerKey,
    }),
    200,
  );
  assert.equal(updated.revision, 2);
  assert.equal(updated.topicNodeId, topic);
  const stale = await call(
    "PATCH",
    `/admin/questions/${created.id}/draft`,
    author.token,
    { revision: 1, content, answerKey },
  );
  assert.equal((await stale.json()).error.code, "revision-conflict");

  await json(await create(author.token, { stableCode: "Q.0002" }), 201);
  const byTopic = await json(
    await call(
      "GET",
      `/admin/questions?examId=${exam}&topicNodeId=${topic}`,
      author.token,
    ),
    200,
  );
  assert.deepEqual(
    byTopic.map((row) => row.stableCode),
    ["Q.0001"],
  );
  assert.ok(byTopic.every((row) => !("answerKey" in row)));
  const all = await json(
    await call("GET", `/admin/questions?examId=${exam}`, author.token),
    200,
  );
  assert.equal(all.length, 2);

  const cleared = await json(
    await call("PATCH", `/admin/questions/${created.id}/draft`, author.token, {
      revision: 2,
      content,
      answerKey,
      topicNodeId: null,
    }),
    200,
  );
  assert.equal(cleared.topicNodeId, null);

  const audit = await pool.query(
    `SELECT action, details_json FROM audit_event
     WHERE resource_id = $1 ORDER BY occurred_at`,
    [created.versionId],
  );
  assert.deepEqual(
    audit.rows.map((row) => row.action),
    [
      "question.draft.created",
      "question.draft.updated",
      "question.draft.updated",
    ],
  );
  assert.doesNotMatch(JSON.stringify(audit.rows), /correctOptionId|Neutron/);
});

test("topics must be published topics of the same exam", async () => {
  for (const [topicNodeId, stableCode] of [
    [subject, "Q.SUBJECT"],
    [otherTopic, "Q.FOREIGN"],
  ]) {
    const response = await create(author.token, { stableCode, topicNodeId });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.details[0].issue, "not-a-topic");
  }
  const rows = await pool.query(
    "SELECT 1 FROM question WHERE exam_id = $1 AND stable_code LIKE 'Q.%' AND stable_code IN ('Q.SUBJECT', 'Q.FOREIGN')",
    [exam],
  );
  assert.equal(rows.rowCount, 0);

  // The database refuses a cross-exam mapping even without the API.
  const version = await pool.query(
    `SELECT v.id FROM question_version v JOIN question q ON q.id = v.question_id
     WHERE q.exam_id = $1 LIMIT 1`,
    [exam],
  );
  await assert.rejects(
    pool.query("UPDATE question_version SET topic_node_id = $2 WHERE id = $1", [
      version.rows[0].id,
      otherTopic,
    ]),
    { code: "23514" },
  );
});

test("people without an author grant for the exam see nothing", async () => {
  const created = await json(
    await create(author.token, { stableCode: "Q.PRIVATE" }),
    201,
  );
  for (const token of [outsider.token, admin.token]) {
    assert.equal((await create(token, { stableCode: "Q.NOPE" })).status, 404);
    assert.equal(
      (await call("GET", `/admin/questions/${created.id}`, token)).status,
      404,
    );
    assert.equal(
      (await call("GET", `/admin/questions?examId=${exam}`, token)).status,
      404,
    );
    assert.equal(
      (
        await call("PATCH", `/admin/questions/${created.id}/draft`, token, {
          revision: 1,
          content,
          answerKey,
        })
      ).status,
      404,
    );
  }
});
