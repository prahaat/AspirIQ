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
const outbox = [];
let app;
let base;
let registration;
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
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/auth`;
  registration = app.get(PublicRegistration);
});

after(async () => {
  try {
    await registration.idle();
    await app.close();
    const users = await pool.query(
      "SELECT user_id FROM user_identity WHERE email LIKE $1",
      [`%-${run}@example.test`],
    );
    const ids = users.rows.map((row) => row.user_id);
    await pool.query("DELETE FROM user_role WHERE user_id = ANY($1::uuid[])", [
      ids,
    ]);
    await pool.query(
      "DELETE FROM password_credential WHERE user_id = ANY($1::uuid[])",
      [ids],
    );
    await pool.query(
      "DELETE FROM email_verification_challenge WHERE identity_id IN (SELECT id FROM user_identity WHERE user_id = ANY($1::uuid[]))",
      [ids],
    );
    await pool.query(
      "DELETE FROM user_identity WHERE user_id = ANY($1::uuid[])",
      [ids],
    );
    await pool.query("DELETE FROM app_user WHERE id = ANY($1::uuid[])", [ids]);
  } finally {
    await pool.end();
    if (originalAuth === undefined) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = originalAuth;
  }
});

async function register(email) {
  const response = await fetch(`${base}/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const body = await response.text();
  await registration.idle();
  return { status: response.status, body };
}

async function verify(token, password = "a long passphrase") {
  const response = await fetch(`${base}/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, displayName: "Asha", password }),
  });
  return { status: response.status, body: await response.json() };
}

test("register, re-register while pending, verify, and get the student role", async () => {
  const email = `learner-${run}@example.test`;
  const first = await register(email);
  assert.equal(first.status, 202);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, email);

  const again = await register(
    email.toUpperCase().replace("EXAMPLE.TEST", "example.test"),
  );
  assert.equal(again.status, 202);
  assert.equal(again.body, first.body);
  assert.equal(outbox.length, 2, "a pending address gets a fresh link");

  const verified = await verify(outbox[1].token);
  assert.equal(verified.status, 200);
  assert.deepEqual(verified.body, { data: { status: "verified" } });

  const user = await pool.query(
    `SELECT u.status, u.display_name, r.code
     FROM user_identity i JOIN app_user u ON u.id = i.user_id
     JOIN user_role ur ON ur.user_id = u.id JOIN role r ON r.id = ur.role_id
     WHERE lower(i.email) = lower($1)`,
    [email],
  );
  assert.deepEqual(user.rows, [
    { status: "active", display_name: "Asha", code: "student" },
  ]);

  const reused = await verify(outbox[1].token);
  assert.equal(reused.status, 400);
  assert.equal(reused.body.error.code, "verification-failed");
  const older = await verify(outbox[0].token);
  assert.equal(
    older.status,
    400,
    "earlier links stop working after activation",
  );
});

test("an active address gets the same response and no email", async () => {
  const email = `active-${run}@example.test`;
  await register(email);
  const token = outbox.at(-1).token;
  assert.equal((await verify(token)).status, 200);
  const sentBefore = outbox.length;

  const existing = await register(email);
  const fresh = await register(`fresh-${run}@example.test`);
  assert.equal(existing.status, 202);
  assert.equal(existing.body, fresh.body);
  assert.equal(
    outbox.length,
    sentBefore + 1,
    "only the fresh address got mail",
  );
});

test("an expired link fails with the generic error", async () => {
  const email = `expired-${run}@example.test`;
  await register(email);
  const token = outbox.at(-1).token;
  await pool.query(
    `UPDATE email_verification_challenge SET created_at = clock_timestamp() - interval '2 hours',
       expires_at = clock_timestamp() - interval '1 second'
     WHERE email_snapshot = $1`,
    [email],
  );
  const result = await verify(token);
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, "verification-failed");
});
