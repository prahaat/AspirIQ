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

// Audit rows are append-only and published exams immutable, so both are left
// behind; queries filter on this run's users and exam codes.
const pool = new pg.Pool({ connectionString });
const run = randomUUID().slice(0, 8);
const RUN = run.toUpperCase();
const outbox = [];
const password = "a long passphrase";
let app;
let root;
let admin;
let publisher;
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

const events = async (where, params) =>
  (
    await pool.query(
      `SELECT actor_user_id, action, resource_type, resource_id, scope_type,
              scope_id, request_id, details_json
       FROM audit_event WHERE ${where} ORDER BY occurred_at, action`,
      params,
    )
  ).rows;

test("audit events cannot be changed or removed", async () => {
  const inserted = await pool.query(
    `INSERT INTO audit_event (action, resource_type) VALUES ('test.append_only', 'test')
     RETURNING id`,
  );
  const id = inserted.rows[0].id;
  for (const sql of [
    "UPDATE audit_event SET action = 'test.changed' WHERE id = $1",
    "DELETE FROM audit_event WHERE id = $1",
  ]) {
    await assert.rejects(pool.query(sql, [id]), { code: "23514" });
  }
  await assert.rejects(pool.query("TRUNCATE audit_event"), { code: "23514" });
  await assert.rejects(
    pool.query(
      "INSERT INTO audit_event (action, resource_type, scope_type) VALUES ('test.bad', 'test', 'exam')",
    ),
    { code: "23514" },
  );
});

test("verification records the default role grant without secrets", async () => {
  const rows = await events("actor_user_id = $1", [admin.userId]);
  const grant = rows.find((row) => row.action === "user.role.granted");
  assert.equal(grant.resource_id, admin.userId);
  assert.deepEqual(grant.details_json, {
    role: "student",
    reason: "email-verified",
  });
  assert.ok(grant.request_id);
});

test("exam administration is audited in the same transaction", async () => {
  const code = `AUDIT_${RUN}`;
  const requestId = `audit-${run}-create`;
  const exam = await json(
    await call(
      "POST",
      "/admin/exams",
      admin.token,
      { code, title: "Audit exam", locale: "en-IN" },
      requestId,
    ),
    201,
  );
  const base = `/admin/exams/${exam.examId}/versions/1`;
  // An incomplete publish fails and must leave no publication event.
  assert.equal(
    (await call("POST", `${base}/publish`, publisher.token)).status,
    404,
  );
  await pool.query(
    `INSERT INTO user_role (user_id, role_id, scope_type, scope_id)
     SELECT $1, id, 'exam', $2 FROM role WHERE code = 'exam_publisher'`,
    [publisher.userId, exam.examId],
  );
  assert.equal(
    (await call("POST", `${base}/publish`, publisher.token)).status,
    422,
  );
  await json(
    await call("PATCH", base, admin.token, {
      title: "Audit exam v1",
      config: { questionTypes: ["single-choice"] },
    }),
    200,
  );
  const subject = await json(
    await call("POST", `${base}/nodes`, admin.token, {
      nodeType: "subject",
      code: "CHE",
      name: "Chemistry",
    }),
    201,
  );
  await json(
    await call("PATCH", `${base}/nodes/${subject.id}`, admin.token, {
      sortOrder: 2,
    }),
    200,
  );
  await json(await call("POST", `${base}/publish`, publisher.token), 200);
  const draft = await json(
    await call("POST", `/admin/exams/${exam.examId}/versions`, admin.token),
    201,
  );
  const copied = draft.nodes[0];
  await json(
    await call(
      "DELETE",
      `/admin/exams/${exam.examId}/versions/2/nodes/${copied.id}`,
      admin.token,
    ),
    204,
  );

  const rows = await events("scope_type = 'exam' AND scope_id = $1", [
    exam.examId,
  ]);
  assert.deepEqual(
    rows.map((row) => row.action),
    [
      "exam.created",
      "exam.version.updated",
      "exam.node.created",
      "exam.node.updated",
      "exam.version.published",
      "exam.version.created",
      "exam.node.deleted",
    ],
  );
  const created = rows[0];
  assert.equal(created.actor_user_id, admin.userId);
  assert.equal(created.request_id, requestId);
  assert.deepEqual(created.details_json, { code, version: 1 });
  assert.deepEqual(rows[1].details_json.fields, ["config", "title"]);
  const published = rows.find((row) => row.action === "exam.version.published");
  assert.equal(published.actor_user_id, publisher.userId);
  assert.equal(published.resource_type, "exam_version");
  assert.deepEqual(published.details_json, { version: 1 });
});

test("no audit row from this run contains a credential", async () => {
  const rows = await pool.query(
    "SELECT details_json::text AS details FROM audit_event WHERE actor_user_id = ANY($1::uuid[])",
    [[admin.userId, publisher.userId]],
  );
  assert.ok(rows.rows.length > 0);
  for (const { details } of rows.rows) {
    assert.doesNotMatch(details, /passphrase|Bearer|[A-Za-z0-9_-]{43}/);
    assert.doesNotMatch(details, new RegExp(admin.token));
  }
});
