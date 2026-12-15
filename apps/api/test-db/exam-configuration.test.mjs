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

// Published exam versions are immutable by trigger, so exams created here are
// left behind; every code carries this run's suffix and assertions filter on it.
const pool = new pg.Pool({ connectionString });
const run = randomUUID().slice(0, 8);
const RUN = run.toUpperCase();
const outbox = [];
const password = "a long passphrase";
let app;
let root;
let admin;
let publisher;
let outsider;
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
  outsider = await signedIn("outsider");
  await grant(admin.userId, "exam_administrator");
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

function call(method, path, token, body) {
  return fetch(`${root}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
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

const createExam = (token, code) =>
  call("POST", "/admin/exams", token, {
    code,
    title: `NEET UG ${code}`,
    locale: "en-IN",
  });

test("an exam is configured, published and served publicly", async () => {
  const code = `NEET_${RUN}`;
  const exam = await json(await createExam(admin.token, code), 201);
  assert.equal(exam.version, 1);
  assert.equal(exam.status, "draft");
  assert.equal((await createExam(admin.token, code)).status, 409);
  const base = `/admin/exams/${exam.examId}/versions/1`;

  await json(
    await call("PATCH", base, admin.token, {
      config: { questionTypes: ["single-choice"] },
    }),
    200,
  );
  const subject = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      nodeType: "subject",
      code: "PHY",
      name: "Physics",
    }),
    201,
  );
  const chapter = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      parentId: subject.id,
      nodeType: "chapter",
      code: "PHY.KIN",
      name: "Kinematics",
      sortOrder: 1,
    }),
    201,
  );
  await json(
    await call("POST", `${base}/nodes`, admin.token, {
      parentId: chapter.id,
      nodeType: "topic",
      code: "PHY.KIN.VEL",
      name: "Velocity",
    }),
    201,
  );
  const wrongParent = await call("POST", `${base}/nodes`, admin.token, {
    parentId: subject.id,
    nodeType: "topic",
    code: "PHY.ODD",
    name: "Odd",
  });
  assert.equal(wrongParent.status, 422);
  const duplicate = await call("POST", `${base}/nodes`, admin.token, {
    nodeType: "subject",
    code: "PHY",
    name: "Physics again",
  });
  assert.equal((await duplicate.json()).error.code, "node-code-taken");
  assert.equal(
    (await call("DELETE", `${base}/nodes/${subject.id}`, admin.token)).status,
    409,
  );

  // The configurator cannot publish; a publisher scoped to this exam can.
  assert.equal(
    (await call("POST", `${base}/publish`, admin.token)).status,
    404,
  );
  await grant(publisher.userId, "exam_publisher", exam.examId);
  const published = await json(
    await call("POST", `${base}/publish`, publisher.token),
    200,
  );
  assert.equal(published.status, "published");
  assert.ok(published.publishedAt);

  const edit = await call("PATCH", base, admin.token, { title: "Changed" });
  assert.equal((await edit.json()).error.code, "version-published");

  const catalog = await json(await call("GET", "/exams"), 200);
  const listed = catalog.find((entry) => entry.code === code);
  assert.equal(listed.version, 1);
  const curriculum = await json(
    await call("GET", `/exams/${exam.examId}/curriculum`),
    200,
  );
  assert.equal(curriculum.subjects[0].code, "PHY");
  assert.equal(curriculum.subjects[0].children[0].children[0].name, "Velocity");

  // Version 2 starts as a copy with fresh node IDs and the same shape.
  const draft = await json(
    await call("POST", `/admin/exams/${exam.examId}/versions`, admin.token),
    201,
  );
  assert.equal(draft.version, 2);
  assert.equal(draft.nodes.length, 3);
  assert.ok(draft.nodes.every((node) => node.id !== subject.id));
  const copiedChapter = draft.nodes.find((node) => node.code === "PHY.KIN");
  const copiedSubject = draft.nodes.find((node) => node.code === "PHY");
  assert.equal(copiedChapter.parentId, copiedSubject.id);
  assert.deepEqual(draft.config, { questionTypes: ["single-choice"] });
  const leaf = draft.nodes.find((node) => node.code === "PHY.KIN.VEL");
  await json(
    await call(
      "DELETE",
      `/admin/exams/${exam.examId}/versions/2/nodes/${leaf.id}`,
      admin.token,
    ),
    204,
  );
  // Drafts never leak into the public catalog.
  const still = await json(await call("GET", `/exams/${exam.examId}`), 200);
  assert.equal(still.version, 1);
});

test("grants decide who can see, create and change exams", async () => {
  const a = await json(await createExam(admin.token, `SCOPE_A_${RUN}`), 201);
  const b = await json(await createExam(admin.token, `SCOPE_B_${RUN}`), 201);
  const scoped = await signedIn("scoped");
  await grant(scoped.userId, "exam_administrator", a.examId);

  assert.equal((await createExam(outsider.token, `NOPE_${RUN}`)).status, 403);
  assert.equal((await createExam(scoped.token, `NOPE_${RUN}`)).status, 403);
  assert.equal(
    (await call("GET", `/admin/exams/${a.examId}/versions/1`, outsider.token))
      .status,
    404,
  );
  assert.equal(
    (await call("GET", `/admin/exams/${b.examId}/versions/1`, scoped.token))
      .status,
    404,
  );
  await json(
    await call("GET", `/admin/exams/${a.examId}/versions/1`, scoped.token),
    200,
  );
  const mine = await json(await call("GET", "/admin/exams", scoped.token), 200);
  assert.deepEqual(
    mine.map((entry) => entry.code),
    [`SCOPE_A_${RUN}`],
  );
  assert.deepEqual(
    await json(await call("GET", "/admin/exams", outsider.token), 200),
    [],
  );
  // Unpublished exams are invisible to the public.
  assert.equal((await call("GET", `/exams/${a.examId}`)).status, 404);
});

test("an incomplete draft cannot be published", async () => {
  const exam = await json(await createExam(admin.token, `EMPTY_${RUN}`), 201);
  await grant(admin.userId, "exam_publisher", exam.examId);
  const response = await call(
    "POST",
    `/admin/exams/${exam.examId}/versions/1/publish`,
    admin.token,
  );
  assert.equal(response.status, 422);
  assert.deepEqual(
    (await response.json()).error.details.map((detail) => detail.issue),
    ["required", "subject-required"],
  );
});

test("two concurrent new drafts leave exactly one", async () => {
  const exam = await json(await createExam(admin.token, `RACE_${RUN}`), 201);
  const base = `/admin/exams/${exam.examId}/versions/1`;
  await call("PATCH", base, admin.token, {
    config: { questionTypes: ["single-choice"] },
  });
  await call("POST", `${base}/nodes`, admin.token, {
    nodeType: "subject",
    code: "BIO",
    name: "Biology",
  });
  await grant(publisher.userId, "exam_publisher", exam.examId);
  await json(await call("POST", `${base}/publish`, publisher.token), 200);
  const results = await Promise.all([
    call("POST", `/admin/exams/${exam.examId}/versions`, admin.token),
    call("POST", `/admin/exams/${exam.examId}/versions`, admin.token),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const drafts = await pool.query(
    "SELECT count(*)::int AS n FROM exam_version WHERE exam_id = $1 AND status = 'draft'",
    [exam.examId],
  );
  assert.equal(drafts.rows[0].n, 1);
});
