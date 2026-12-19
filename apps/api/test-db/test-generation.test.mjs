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
  const first = await publishedExam(`TS_${RUN}`);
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
      stableCode: `TS.${sequence}`,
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

const published = [];

test("templates are drafted, checked against the curriculum and frozen on publish", async () => {
  const bad = await call("POST", "/admin/test-templates", admin.token, {
    examId: exam,
    code: "BAD",
    ...settings({ sections: [{ subjectCode: "BIO", questionCount: 3 }] }),
  });
  const draftTemplate = await json(bad, 201);
  assert.equal(draftTemplate.status, "draft");
  assert.equal(draftTemplate.questionCount, 3);

  // Students only see published templates.
  const visible = await json(
    await call("GET", `/test-templates?examId=${exam}`, student.token),
    200,
  );
  assert.equal(
    visible.some((template) => template.id === draftTemplate.id),
    false,
  );

  // Only exam publishers publish; the subject must exist.
  assert.equal(
    (
      await call(
        "POST",
        `/admin/test-templates/${draftTemplate.id}/publish`,
        student.token,
      )
    ).status,
    404,
  );
  const unknown = await call(
    "POST",
    `/admin/test-templates/${draftTemplate.id}/publish`,
    publisher.token,
  );
  assert.equal(unknown.status, 422);
  assert.deepEqual((await unknown.json()).error.details, [
    { field: "sections[0].subjectCode", issue: "unknown-subject" },
  ]);

  await json(
    await call(
      "PATCH",
      `/admin/test-templates/${draftTemplate.id}/draft`,
      admin.token,
      { sections: [{ subjectCode: "PHY", questionCount: 2 }] },
    ),
    200,
  );
  const live = await json(
    await call(
      "POST",
      `/admin/test-templates/${draftTemplate.id}/publish`,
      publisher.token,
    ),
    200,
  );
  assert.equal(live.status, "published");
  assert.equal(live.questionCount, 2);

  const edit = await call(
    "PATCH",
    `/admin/test-templates/${draftTemplate.id}/draft`,
    admin.token,
    { title: "Changed" },
  );
  assert.equal(edit.status, 409);
  assert.equal((await edit.json()).error.code, "no-draft");
  await assert.rejects(
    pool.query("UPDATE test_template_version SET title = 'x' WHERE id = $1", [
      live.versionId,
    ]),
    { code: "23514" },
  );

  const next = await json(
    await call(
      "POST",
      `/admin/test-templates/${draftTemplate.id}/drafts`,
      admin.token,
    ),
    201,
  );
  assert.equal(next.version, 2);
  assert.equal(next.status, "draft");
  assert.equal(
    (
      await call(
        "POST",
        `/admin/test-templates/${draftTemplate.id}/drafts`,
        admin.token,
      )
    ).status,
    409,
  );
  // Students still get the published version 1.
  const listed = await json(
    await call("GET", `/test-templates?examId=${exam}`, student.token),
    200,
  );
  assert.equal(
    listed.find((template) => template.id === draftTemplate.id).version,
    1,
  );
});

test("a student gets a reproducible snapshot of published questions only", async () => {
  for (let index = 0; index < 4; index += 1) {
    published.push(await publishedQuestion());
  }
  const unpublished = await draft();
  const retired = await publishedQuestion();
  await json(await step(qpublisher.token, retired, "retire"), 200);
  const template = await publishedTemplate();

  const created = await call("POST", "/tests", student.token, {
    templateId: template.id,
  });
  const receipt = await json(created, 201);
  assert.equal(receipt.questionCount, 3);
  assert.equal(receipt.durationSeconds, 600);
  assert.equal(receipt.selectionVersion, "seeded-md5-v1");

  const response = await call("GET", `/tests/${receipt.testId}`, student.token);
  const body = await response.clone().text();
  const testView = await json(response, 200);
  assert.doesNotMatch(body, /answerKey|correctOptionId/);
  assert.deepEqual(
    testView.items.map((item) => item.position),
    [1, 2, 3],
  );
  const publishedVersions = new Set(published.map((q) => q.versionId));
  for (const item of testView.items) {
    assert.ok(publishedVersions.has(item.questionVersionId));
    assert.equal(item.sectionCode, "PHY");
    assert.equal(item.marks, 4);
    assert.equal(item.negativeMarks, 1);
    assert.equal(item.stem, content.stem);
  }
  assert.ok(
    !testView.items.some(
      (item) =>
        item.questionVersionId === unpublished.versionId ||
        item.questionVersionId === retired.versionId,
    ),
  );

  // The stored seed reproduces the same selection and order.
  const stored = await pool.query(
    "SELECT seed, exam_version_id, snapshot_hash FROM test WHERE id = $1",
    [receipt.testId],
  );
  const replay = await pool.query(
    `SELECT v.id FROM question_version v
     JOIN question q ON q.id = v.question_id
     WHERE q.exam_id = $1 AND v.status = 'published'
     ORDER BY md5($2 || v.id::text), v.id LIMIT 3`,
    [exam, stored.rows[0].seed],
  );
  assert.deepEqual(
    replay.rows.map((row) => row.id),
    testView.items.map((item) => item.questionVersionId),
  );
  assert.match(stored.rows[0].snapshot_hash, /^[0-9a-f]{64}$/);

  // Other people cannot read it; snapshots cannot change.
  assert.equal(
    (await call("GET", `/tests/${receipt.testId}`, other.token)).status,
    404,
  );
  await assert.rejects(
    pool.query("UPDATE test SET duration_seconds = 61 WHERE id = $1", [
      receipt.testId,
    ]),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query("DELETE FROM test_item WHERE test_id = $1", [receipt.testId]),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO test_item (test_id, position, question_version_id,
         section_code, marks, negative_marks)
       VALUES ($1, 99, $2, 'PHY', 4, 1)`,
      [receipt.testId, unpublished.versionId],
    ),
    { code: "23514" },
  );

  const audit = await pool.query(
    "SELECT actor_user_id, details_json FROM audit_event WHERE action = 'test.generated' AND resource_id = $1",
    [receipt.testId],
  );
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].actor_user_id, student.userId);
  assert.equal(audit.rows[0].details_json.questionCount, 3);
});

test("retries with the same Idempotency-Key return the same test", async () => {
  const template = await publishedTemplate({
    sections: [{ subjectCode: "PHY", questionCount: 2 }],
  });
  const key = `retry-${run}`;
  const generate = (templateId) =>
    fetch(`${root}/tests`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${student.token}`,
        "idempotency-key": key,
      },
      body: JSON.stringify({ templateId }),
    });
  const first = await json(await generate(template.id), 201);
  const again = await json(await generate(template.id), 200);
  assert.equal(again.testId, first.testId);

  const otherTemplate = await publishedTemplate({
    sections: [{ subjectCode: "PHY", questionCount: 1 }],
  });
  const reused = await generate(otherTemplate.id);
  assert.equal(reused.status, 409);
  assert.equal((await reused.json()).error.code, "idempotency-key-reused");

  const count = await pool.query(
    "SELECT count(*)::int AS n FROM test WHERE user_id = $1 AND idempotency_key = $2",
    [student.userId, key],
  );
  assert.equal(count.rows[0].n, 1);
});

test("a shortage is reported per section and stores nothing", async () => {
  const template = await publishedTemplate({
    sections: [{ subjectCode: "PHY", questionCount: 50 }],
  });
  const before = await pool.query(
    "SELECT count(*)::int AS n FROM test WHERE user_id = $1",
    [other.userId],
  );
  const short = await call("POST", "/tests", other.token, {
    templateId: template.id,
  });
  assert.equal(short.status, 409);
  const error = (await short.json()).error;
  assert.equal(error.code, "insufficient-questions");
  assert.deepEqual(error.details, [
    { field: "sections.PHY", issue: `needs-50-has-${published.length}` },
  ]);
  const afterwards = await pool.query(
    "SELECT count(*)::int AS n FROM test WHERE user_id = $1",
    [other.userId],
  );
  assert.equal(afterwards.rows[0].n, before.rows[0].n);

  // Drafts and unknown templates look the same: not found.
  const draftOnly = await json(
    await call("POST", "/admin/test-templates", admin.token, {
      examId: exam,
      code: "DRAFTONLY",
      ...settings(),
    }),
    201,
  );
  for (const templateId of [draftOnly.id, randomUUID()]) {
    assert.equal(
      (await call("POST", "/tests", other.token, { templateId })).status,
      404,
    );
  }
});
