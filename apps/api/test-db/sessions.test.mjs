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
let root;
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

function post(path, body, token) {
  return fetch(`${root}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const authed = (path, token, method = "GET") =>
  fetch(`${root}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
  });

async function account(name) {
  const email = `${name}-${run}@example.test`;
  await post("/auth/register", { email });
  await app.get(PublicRegistration).idle();
  const verified = await post("/auth/verify-email", {
    token: outbox.at(-1).token,
    displayName: name,
    password,
  });
  assert.equal(verified.status, 200);
  return email;
}

async function login(email) {
  const response = await post("/auth/login", { email, password });
  assert.equal(response.status, 200);
  return (await response.json()).data;
}

const refresh = (refreshToken) => post("/auth/refresh", { refreshToken });

test("refresh rotates both tokens and retires the old pair", async () => {
  const first = await login(await account("rotate"));
  const response = await refresh(first.refreshToken);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const second = (await response.json()).data;
  assert.notEqual(second.refreshToken, first.refreshToken);
  assert.notEqual(second.accessToken, first.accessToken);
  assert.equal(second.refreshTokenExpiresAt, first.refreshTokenExpiresAt);
  assert.equal((await authed("/auth/me", first.accessToken)).status, 401);
  assert.equal((await authed("/auth/me", second.accessToken)).status, 200);
});

test("reusing a rotated refresh token revokes the whole session", async () => {
  const first = await login(await account("replay"));
  const second = (await (await refresh(first.refreshToken)).json()).data;
  const replay = await refresh(first.refreshToken);
  assert.equal(replay.status, 401);
  assert.equal((await replay.json()).error.code, "invalid-refresh-token");
  assert.equal((await refresh(second.refreshToken)).status, 401);
  assert.equal((await authed("/auth/me", second.accessToken)).status, 401);
});

test("two concurrent refreshes with one token end with the session revoked", async () => {
  const first = await login(await account("race"));
  const results = await Promise.all([
    refresh(first.refreshToken),
    refresh(first.refreshToken),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 401]);
  const winner = await results.find((r) => r.status === 200).json();
  assert.equal(
    (await authed("/auth/me", winner.data.accessToken)).status,
    401,
    "no grace period: the race counts as reuse",
  );
});

test("expired sessions and disabled users cannot refresh", async () => {
  const email = await account("expire");
  const expired = await login(email);
  await pool.query(
    `UPDATE auth_session SET created_at = clock_timestamp() - interval '2 days',
       access_expires_at = clock_timestamp() - interval '1 day 1 second',
       expires_at = clock_timestamp() - interval '1 day'
     WHERE revoked_at IS NULL AND user_id = (SELECT user_id FROM user_identity WHERE email = $1)`,
    [email],
  );
  assert.equal((await refresh(expired.refreshToken)).status, 401);
  const live = await login(email);
  await pool.query(
    "UPDATE app_user SET status = 'disabled' WHERE id = (SELECT user_id FROM user_identity WHERE email = $1)",
    [email],
  );
  assert.equal((await refresh(live.refreshToken)).status, 401);
});

test("logout revokes the current session only", async () => {
  const email = await account("logout");
  const phone = await login(email);
  const laptop = await login(email);
  const out = await post("/auth/logout", undefined, phone.accessToken);
  assert.equal(out.status, 204);
  assert.equal((await authed("/auth/me", phone.accessToken)).status, 401);
  assert.equal((await refresh(phone.refreshToken)).status, 401);
  assert.equal((await authed("/auth/me", laptop.accessToken)).status, 200);
});

test("users list and revoke only their own sessions", async () => {
  const alice = await account("alice");
  const bob = await account("bob");
  const aliceOld = await login(alice);
  const aliceNow = await login(alice);
  const bobNow = await login(bob);
  // Rotation keeps the same session ID in the list.
  const aliceRotated = (await (await refresh(aliceNow.refreshToken)).json())
    .data;

  const listed = (
    await (await authed("/me/sessions", aliceRotated.accessToken)).json()
  ).data;
  assert.equal(listed.length, 2);
  assert.deepEqual(listed.map((s) => s.current).sort(), [false, true]);
  const other = listed.find((s) => !s.current);

  const bobTries = await authed(
    `/me/sessions/${other.id}`,
    bobNow.accessToken,
    "DELETE",
  );
  assert.equal(bobTries.status, 404);
  assert.equal((await authed("/auth/me", aliceOld.accessToken)).status, 200);
  const bobList = (
    await (await authed("/me/sessions", bobNow.accessToken)).json()
  ).data;
  assert.equal(bobList.length, 1);
  assert.equal(
    bobList.some((s) => s.id === other.id),
    false,
  );

  const revoked = await authed(
    `/me/sessions/${other.id}`,
    aliceRotated.accessToken,
    "DELETE",
  );
  assert.equal(revoked.status, 204);
  assert.equal((await authed("/auth/me", aliceOld.accessToken)).status, 401);
  assert.equal((await refresh(aliceOld.refreshToken)).status, 401);
  const again = await authed(
    `/me/sessions/${other.id}`,
    aliceRotated.accessToken,
    "DELETE",
  );
  assert.equal(again.status, 404);
  assert.equal(
    (
      await authed(
        "/me/sessions/not-a-uuid",
        aliceRotated.accessToken,
        "DELETE",
      )
    ).status,
    404,
  );
});
