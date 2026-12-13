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
const password = "a long passphrase";
let app;
let base;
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

function post(path, body) {
  return fetch(`${base}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function activeAccount(name) {
  const email = `${name}-${run}@example.test`;
  await post("register", { email });
  await app.get(PublicRegistration).idle();
  const token = outbox.at(-1).token;
  const verified = await post("verify-email", {
    token,
    displayName: name,
    password,
  });
  assert.equal(verified.status, 200);
  return email;
}

test("sign in, call /me with the access token, and store only hashes", async () => {
  const email = await activeAccount("signin");
  const response = await post("login", { email, password });
  const { data } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(data.tokenType, "Bearer");
  assert.match(data.accessToken, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(
    new Date(data.accessTokenExpiresAt) < new Date(data.refreshTokenExpiresAt),
  );

  const me = await fetch(`${base}/me`, {
    headers: { authorization: `Bearer ${data.accessToken}` },
  });
  assert.equal(me.status, 200);
  const profile = (await me.json()).data;
  assert.equal(profile.email, email);
  assert.equal(profile.displayName, "signin");
  assert.deepEqual(profile.roles, ["student"]);

  const stored = await pool.query(
    "SELECT access_hash, refresh_hash FROM auth_session WHERE user_id = $1",
    [profile.id],
  );
  assert.equal(stored.rowCount, 1);
  assert.notEqual(stored.rows[0].access_hash, data.accessToken);
  assert.notEqual(stored.rows[0].refresh_hash, data.refreshToken);
});

test("wrong password, unknown, pending and disabled accounts get the same 401", async () => {
  const email = await activeAccount("same401");
  await post("register", { email: `pending-${run}@example.test` });
  await app.get(PublicRegistration).idle();
  const disabled = await activeAccount("disabled");
  await pool.query(
    `UPDATE app_user SET status = 'disabled' WHERE id =
       (SELECT user_id FROM user_identity WHERE email = $1)`,
    [disabled],
  );
  const bodies = [];
  for (const attempt of [
    { email, password: "wrong passphrase" },
    { email: `nobody-${run}@example.test`, password },
    { email: `pending-${run}@example.test`, password },
    { email: disabled, password },
  ]) {
    const response = await post("login", attempt);
    assert.equal(response.status, 401);
    const json = await response.json();
    assert.equal(json.error.code, "invalid-credentials");
    delete json.error.correlationId;
    bodies.push(JSON.stringify(json));
  }
  assert.equal(new Set(bodies).size, 1);
});

test("revoked, expired and disabled-user access tokens are refused", async () => {
  const email = await activeAccount("revoke");
  const meWith = (token) =>
    fetch(`${base}/me`, { headers: { authorization: `Bearer ${token}` } });

  const first = (await (await post("login", { email, password })).json()).data;
  await pool.query(
    "UPDATE auth_session SET revoked_at = clock_timestamp() WHERE user_id = (SELECT user_id FROM user_identity WHERE email = $1)",
    [email],
  );
  assert.equal((await meWith(first.accessToken)).status, 401);

  const second = (await (await post("login", { email, password })).json()).data;
  await pool.query(
    `UPDATE auth_session SET access_expires_at = clock_timestamp() - interval '1 second'
     WHERE revoked_at IS NULL AND user_id = (SELECT user_id FROM user_identity WHERE email = $1)`,
    [email],
  );
  assert.equal((await meWith(second.accessToken)).status, 401);

  const third = (await (await post("login", { email, password })).json()).data;
  assert.equal((await meWith(third.accessToken)).status, 200);
  await pool.query(
    "UPDATE app_user SET status = 'disabled' WHERE id = (SELECT user_id FROM user_identity WHERE email = $1)",
    [email],
  );
  assert.equal((await meWith(third.accessToken)).status, 401);
});

test("the schema keeps access tokens paired and within the session", async () => {
  const user = await pool.query(
    "SELECT user_id FROM user_identity WHERE email = $1",
    [`signin-${run}@example.test`],
  );
  const userId = user.rows[0].user_id;
  await assert.rejects(
    pool.query(
      `INSERT INTO auth_session (user_id, refresh_hash, family_id, expires_at, access_hash)
       VALUES ($1, $2, gen_random_uuid(), now() + interval '1 hour', 'x')`,
      [userId, randomUUID()],
    ),
    { code: "23514" },
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO auth_session (user_id, refresh_hash, family_id, expires_at, access_hash, access_expires_at)
       VALUES ($1, $2, gen_random_uuid(), now() + interval '1 hour', $3, now() + interval '2 hours')`,
      [userId, randomUUID(), randomUUID()],
    ),
    { code: "23514" },
  );
});
