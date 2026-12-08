import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import {
  EmailVerification,
  VerificationUnavailableError,
} from "../dist/identity/email-verification.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required for database tests");
const database = new URL(connectionString).pathname.slice(1);
if (!/^aspiriq_test_[a-z0-9_]+$/.test(database)) {
  throw new Error("Database tests require an aspiriq_test_* database");
}

const pool = new pg.Pool({ connectionString });
const verification = new EmailVerification(pool);
const users = [];
const roleId = randomUUID();
const extraRoleId = randomUUID();

async function createPendingUser() {
  const userId = randomUUID();
  const identityId = randomUUID();
  const email = `${userId}@example.test`;
  users.push(userId);
  await pool.query(
    "INSERT INTO app_user (id, display_name) VALUES ($1, 'Test')",
    [userId],
  );
  await pool.query(
    "INSERT INTO user_identity (id, user_id, provider, provider_subject, email) VALUES ($1, $2, 'password', $3, $3)",
    [identityId, userId, email],
  );
  await pool.query(
    "INSERT INTO password_credential (user_id, password_hash) VALUES ($1, 'synthetic-hash')",
    [userId],
  );
  return { userId, identityId, email };
}

before(async () => {
  await pool.query("INSERT INTO role (id, code) VALUES ($1, 'student')", [
    roleId,
  ]);
  await pool.query("INSERT INTO role (id, code) VALUES ($1, $2)", [
    extraRoleId,
    `extra_${extraRoleId}`,
  ]);
});

after(async () => {
  try {
    await pool.query(
      "DELETE FROM email_verification_challenge WHERE identity_id IN (SELECT id FROM user_identity WHERE user_id = ANY($1::uuid[]))",
      [users],
    );
    await pool.query("DELETE FROM user_role WHERE user_id = ANY($1::uuid[])", [
      users,
    ]);
    await pool.query(
      "DELETE FROM password_credential WHERE user_id = ANY($1::uuid[])",
      [users],
    );
    await pool.query(
      "DELETE FROM user_identity WHERE user_id = ANY($1::uuid[])",
      [users],
    );
    await pool.query("DELETE FROM app_user WHERE id = ANY($1::uuid[])", [
      users,
    ]);
    await pool.query("DELETE FROM role WHERE id IN ($1, $2)", [
      roleId,
      extraRoleId,
    ]);
  } finally {
    await pool.end();
  }
});

test("verification stores only a hash and activates exactly once", async () => {
  const user = await createPendingUser();
  const issued = await verification.issue(user.userId, user.identityId, 300);
  assert.equal(issued.email, user.email);
  const stored = await pool.query(
    "SELECT token_hash FROM email_verification_challenge WHERE identity_id = $1",
    [user.identityId],
  );
  assert.deepEqual(
    stored.rows[0].token_hash,
    createHash("sha256").update(issued.token, "ascii").digest(),
  );
  const attempts = await Promise.allSettled([
    verification.verify(issued.token),
    verification.verify(issued.token),
  ]);
  assert.equal(
    attempts.filter((attempt) => attempt.status === "fulfilled").length,
    1,
  );
  assert.ok(
    attempts.find((attempt) => attempt.status === "rejected").reason instanceof
      VerificationUnavailableError,
  );
  const saved = await pool.query(
    `SELECT u.status, u.email_verified_at, i.verified_at, r.role_id, r.scope_type
     FROM app_user u JOIN user_identity i ON i.user_id = u.id
     JOIN user_role r ON r.user_id = u.id WHERE u.id = $1`,
    [user.userId],
  );
  assert.equal(saved.rowCount, 1);
  assert.equal(saved.rows[0].status, "active");
  assert.ok(saved.rows[0].email_verified_at);
  assert.ok(saved.rows[0].verified_at);
  assert.equal(saved.rows[0].role_id, roleId);
  assert.equal(saved.rows[0].scope_type, "global");
  await assert.rejects(
    verification.verify(issued.token),
    VerificationUnavailableError,
  );
});

test("expired challenges cannot activate an account", async () => {
  const user = await createPendingUser();
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await pool.query(
    `UPDATE email_verification_challenge
     SET created_at = clock_timestamp() - interval '3 seconds',
         expires_at = clock_timestamp() - interval '1 second'
     WHERE identity_id = $1`,
    [user.identityId],
  );
  await assert.rejects(
    verification.verify(issued.token),
    VerificationUnavailableError,
  );
  const saved = await pool.query("SELECT status FROM app_user WHERE id = $1", [
    user.userId,
  ]);
  assert.equal(saved.rows[0].status, "pending_verification");
});

test("changed email or missing credentials cannot activate an account", async () => {
  const user = await createPendingUser();
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await pool.query("UPDATE user_identity SET email = $1 WHERE id = $2", [
    `changed-${user.email}`,
    user.identityId,
  ]);
  await assert.rejects(
    verification.verify(issued.token),
    VerificationUnavailableError,
  );
  await pool.query("UPDATE user_identity SET email = $1 WHERE id = $2", [
    user.email,
    user.identityId,
  ]);
  await pool.query("DELETE FROM password_credential WHERE user_id = $1", [
    user.userId,
  ]);
  await assert.rejects(
    verification.verify(issued.token),
    VerificationUnavailableError,
  );
  await assert.rejects(
    verification.issue(user.userId, user.identityId, 300),
    VerificationUnavailableError,
  );
  const saved = await pool.query(
    `SELECT u.status, i.verified_at, c.consumed_at
     FROM app_user u JOIN user_identity i ON i.user_id = u.id
     JOIN email_verification_challenge c ON c.identity_id = i.id WHERE u.id = $1`,
    [user.userId],
  );
  assert.equal(saved.rows[0].status, "pending_verification");
  assert.equal(saved.rows[0].verified_at, null);
  assert.equal(saved.rows[0].consumed_at, null);
});

test("unexpected role assignments prevent verification without consuming the token", async () => {
  const user = await createPendingUser();
  await pool.query("INSERT INTO user_role (user_id, role_id) VALUES ($1, $2)", [
    user.userId,
    extraRoleId,
  ]);
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await assert.rejects(verification.verify(issued.token), /unapproved role/);
  const saved = await pool.query(
    `SELECT u.status, c.consumed_at FROM app_user u
     JOIN user_identity i ON i.user_id = u.id
     JOIN email_verification_challenge c ON c.identity_id = i.id WHERE u.id = $1`,
    [user.userId],
  );
  assert.equal(saved.rows[0].status, "pending_verification");
  assert.equal(saved.rows[0].consumed_at, null);
});

test("missing default role rolls back activation and permits a retry after provisioning", async () => {
  const user = await createPendingUser();
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await pool.query("UPDATE role SET code = $1 WHERE id = $2", [
    `unavailable_${roleId}`,
    roleId,
  ]);
  try {
    await assert.rejects(verification.verify(issued.token), /not provisioned/);
    const saved = await pool.query(
      `SELECT u.status, i.verified_at, c.consumed_at
       FROM app_user u JOIN user_identity i ON i.user_id = u.id
       JOIN email_verification_challenge c ON c.identity_id = i.id WHERE u.id = $1`,
      [user.userId],
    );
    assert.equal(saved.rows[0].status, "pending_verification");
    assert.equal(saved.rows[0].verified_at, null);
    assert.equal(saved.rows[0].consumed_at, null);
  } finally {
    await pool.query("UPDATE role SET code = 'student' WHERE id = $1", [
      roleId,
    ]);
  }
  await verification.verify(issued.token);
});

test("one verified challenge makes other outstanding challenges unusable", async () => {
  const user = await createPendingUser();
  const first = await verification.issue(user.userId, user.identityId, 300);
  const second = await verification.issue(user.userId, user.identityId, 300);
  await verification.verify(first.token);
  await assert.rejects(
    verification.verify(second.token),
    VerificationUnavailableError,
  );
});

test("invalid identity and disabled account cannot receive a token", async () => {
  const user = await createPendingUser();
  await assert.rejects(
    verification.issue(randomUUID(), user.identityId, 300),
    VerificationUnavailableError,
  );
  await pool.query("UPDATE app_user SET status = 'disabled' WHERE id = $1", [
    user.userId,
  ]);
  await assert.rejects(
    verification.issue(user.userId, user.identityId, 300),
    VerificationUnavailableError,
  );
});
