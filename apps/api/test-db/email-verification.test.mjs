import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import {
  EmailVerification,
  VerificationUnavailableError,
} from "../dist/features/identity/email-verification.js";
import { Registration } from "../dist/features/identity/registration.js";
import {
  hashPassword,
  verifyPassword,
} from "../dist/features/identity/password.js";
import {
  AuthenticationFailedError,
  PasswordAuthentication,
} from "../dist/features/identity/password-authentication.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required for database tests");
const database = new URL(connectionString).pathname.slice(1);
if (!/^aspiriq_test_[a-z0-9_]+$/.test(database)) {
  throw new Error("Database tests require an aspiriq_test_* database");
}

const pool = new pg.Pool({ connectionString });
const verification = new EmailVerification(pool);
const registration = new Registration(pool);
const authentication = new PasswordAuthentication(pool);
const users = [];
let roleId;
const extraRoleId = randomUUID();
const details = { displayName: "Student", password: "student password" };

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
  // Migration 0005 seeds the student role.
  const student = await pool.query(
    "SELECT id FROM role WHERE code = 'student'",
  );
  assert.equal(student.rowCount, 1, "migration 0005 seeds the student role");
  roleId = student.rows[0].id;
  await pool.query("INSERT INTO role (id, code) VALUES ($1, $2)", [
    extraRoleId,
    `extra_${extraRoleId}`,
  ]);
});

after(async () => {
  try {
    await pool.query(
      "DELETE FROM auth_session WHERE user_id = ANY($1::uuid[])",
      [users],
    );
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
    // Keep the seeded student role; remove only the role this test created.
    await pool.query("DELETE FROM role WHERE id = $1", [extraRoleId]);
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
    verification.verify(issued.token, details),
    verification.verify(issued.token, details),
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
    verification.verify(issued.token, details),
    VerificationUnavailableError,
  );
});

test("registration creates a pending account and verification activates it", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email: ` ${email} ` }, 300);
  users.push(issued.userId);
  const pending = await pool.query(
    `SELECT u.status, u.display_name, i.email, pc.password_hash, c.token_hash
     FROM app_user u JOIN user_identity i ON i.user_id = u.id
     LEFT JOIN password_credential pc ON pc.user_id = u.id
     JOIN email_verification_challenge c ON c.identity_id = i.id WHERE u.id = $1`,
    [issued.userId],
  );
  assert.equal(pending.rows[0].status, "pending_verification");
  assert.equal(pending.rows[0].display_name, "Pending verification");
  assert.equal(pending.rows[0].email, email);
  assert.equal(pending.rows[0].password_hash, null);
  assert.deepEqual(
    pending.rows[0].token_hash,
    createHash("sha256").update(issued.token, "ascii").digest(),
  );
  const rolesBefore = await pool.query(
    "SELECT id FROM user_role WHERE user_id = $1",
    [issued.userId],
  );
  assert.equal(rolesBefore.rowCount, 0);
  await verification.verify(issued.token, {
    displayName: " Test student ",
    password: "test password",
  });
  const active = await pool.query(
    `SELECT u.status, u.display_name, r.role_id, pc.password_hash
     FROM app_user u JOIN user_role r ON r.user_id = u.id
     JOIN password_credential pc ON pc.user_id = u.id WHERE u.id = $1`,
    [issued.userId],
  );
  assert.equal(active.rows[0].status, "active");
  assert.equal(active.rows[0].display_name, "Test student");
  assert.equal(active.rows[0].role_id, roleId);
  assert.equal(
    await verifyPassword("test password", active.rows[0].password_hash),
    true,
  );
});

test("only verified active accounts authenticate with their current password", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email }, 300);
  users.push(issued.userId);
  await assert.rejects(
    authentication.authenticate(email, details.password),
    AuthenticationFailedError,
  );
  await assert.rejects(
    authentication.authenticate(
      `${randomUUID()}@example.test`,
      details.password,
    ),
    AuthenticationFailedError,
  );
  await verification.verify(issued.token, details);
  assert.equal(
    await authentication.authenticate(email.toUpperCase(), details.password),
    issued.userId,
  );
  await assert.rejects(
    authentication.authenticate(email, "wrong password"),
    AuthenticationFailedError,
  );
  await pool.query("UPDATE app_user SET status = 'disabled' WHERE id = $1", [
    issued.userId,
  ]);
  await assert.rejects(
    authentication.authenticate(email, details.password),
    AuthenticationFailedError,
  );
});

test("authentication rechecks database changes made during password verification", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email }, 300);
  users.push(issued.userId);
  await verification.verify(issued.token, details);
  const saved = await pool.query(
    "SELECT password_hash FROM password_credential WHERE user_id = $1",
    [issued.userId],
  );
  const originalHash = saved.rows[0].password_hash;
  const replacementHash = await hashPassword("new password");

  for (const change of [
    () =>
      pool.query(
        "UPDATE password_credential SET password_hash = $1 WHERE user_id = $2",
        [replacementHash, issued.userId],
      ),
    () =>
      pool.query("UPDATE app_user SET status = 'disabled' WHERE id = $1", [
        issued.userId,
      ]),
  ]) {
    let queries = 0;
    const racingAuthentication = new PasswordAuthentication({
      async query(...args) {
        queries += 1;
        if (queries === 2) await change();
        return pool.query(...args);
      },
    });
    await assert.rejects(
      racingAuthentication.authenticate(email, details.password),
      AuthenticationFailedError,
    );
    await pool.query(
      "UPDATE password_credential SET password_hash = $1 WHERE user_id = $2",
      [originalHash, issued.userId],
    );
  }
});

test("session creation locks the account and stores distinct hashed refresh credentials", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email }, 300);
  users.push(issued.userId);
  await verification.verify(issued.token, details);

  const lockingAuthentication = new PasswordAuthentication({
    query: (...args) => pool.query(...args),
    async connect() {
      const client = await pool.connect();
      return {
        async query(sql, params) {
          if (sql.includes("INSERT INTO auth_session")) {
            for (const [table, column, id] of [
              ["app_user", "id", issued.userId],
              ["user_identity", "user_id", issued.userId],
              ["password_credential", "user_id", issued.userId],
            ]) {
              await assert.rejects(
                pool.query(
                  `SELECT ${column} FROM ${table} WHERE ${column} = $1 FOR UPDATE NOWAIT`,
                  [id],
                ),
                { code: "55P03" },
              );
            }
          }
          return client.query(sql, params);
        },
        release: (...args) => client.release(...args),
      };
    },
  });
  const first = await lockingAuthentication.createSession(
    email,
    details.password,
    300,
  );
  const second = await authentication.createSession(
    email,
    details.password,
    300,
  );
  assert.notEqual(first.refreshToken, second.refreshToken);
  assert.notEqual(first.sessionId, second.sessionId);
  assert.equal(first.userId, issued.userId);
  assert.ok(first.expiresAt.getTime() > Date.now());
  const saved = await pool.query(
    "SELECT refresh_hash, family_id, revoked_at FROM auth_session WHERE id = $1",
    [first.sessionId],
  );
  assert.equal(
    saved.rows[0].refresh_hash,
    createHash("sha256").update(first.refreshToken, "ascii").digest("hex"),
  );
  assert.ok(saved.rows[0].family_id);
  assert.equal(saved.rows[0].revoked_at, null);
});

test("a credential or account changed before the session transaction is rejected", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email }, 300);
  users.push(issued.userId);
  await verification.verify(issued.token, details);
  const original = await pool.query(
    "SELECT password_hash FROM password_credential WHERE user_id = $1",
    [issued.userId],
  );
  const replacementHash = await hashPassword("new password");
  for (const change of [
    () =>
      pool.query(
        "UPDATE password_credential SET password_hash = $1 WHERE user_id = $2",
        [replacementHash, issued.userId],
      ),
    () =>
      pool.query("UPDATE app_user SET status = 'disabled' WHERE id = $1", [
        issued.userId,
      ]),
  ]) {
    const racingAuthentication = new PasswordAuthentication({
      query: (...args) => pool.query(...args),
      async connect() {
        await change();
        return pool.connect();
      },
    });
    await assert.rejects(
      racingAuthentication.createSession(email, details.password, 300),
      AuthenticationFailedError,
    );
    await pool.query(
      "UPDATE password_credential SET password_hash = $1 WHERE user_id = $2",
      [original.rows[0].password_hash, issued.userId],
    );
  }
  const sessions = await pool.query(
    "SELECT id FROM auth_session WHERE user_id = $1",
    [issued.userId],
  );
  assert.equal(sessions.rowCount, 0);
});

test("case-insensitive duplicate registration leaves no orphan account", async () => {
  const email = `${randomUUID()}@example.test`;
  const issued = await registration.createPending({ email }, 300);
  users.push(issued.userId);
  await assert.rejects(
    registration.createPending({ email: email.toUpperCase() }, 300),
    { code: "23505" },
  );
  const accounts = await pool.query(
    "SELECT id FROM app_user u WHERE display_name = 'Pending verification' AND NOT EXISTS (SELECT 1 FROM user_identity i WHERE i.user_id = u.id)",
  );
  assert.equal(accounts.rowCount, 0);
});

test("competing registrations for one email create only one account", async () => {
  const email = `${randomUUID()}@example.test`;
  const input = { email };
  const outcomes = await Promise.allSettled([
    registration.createPending(input, 300),
    registration.createPending(input, 300),
  ]);
  const successes = outcomes.filter(
    (outcome) => outcome.status === "fulfilled",
  );
  for (const success of successes) users.push(success.value.userId);
  assert.equal(successes.length, 1);
  const failure = outcomes.find((outcome) => outcome.status === "rejected");
  assert.equal(failure.reason.code, "23505");
  const accounts = await pool.query(
    "SELECT id FROM app_user u WHERE display_name = 'Pending verification' AND NOT EXISTS (SELECT 1 FROM user_identity i WHERE i.user_id = u.id)",
  );
  assert.equal(accounts.rowCount, 0);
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
    verification.verify(issued.token, details),
    VerificationUnavailableError,
  );
  const saved = await pool.query("SELECT status FROM app_user WHERE id = $1", [
    user.userId,
  ]);
  assert.equal(saved.rows[0].status, "pending_verification");
});

test("changed email cannot activate the old challenge", async () => {
  const user = await createPendingUser();
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await pool.query("UPDATE user_identity SET email = $1 WHERE id = $2", [
    `changed-${user.email}`,
    user.identityId,
  ]);
  await assert.rejects(
    verification.verify(issued.token, details),
    VerificationUnavailableError,
  );
  await pool.query("UPDATE user_identity SET email = $1 WHERE id = $2", [
    user.email,
    user.identityId,
  ]);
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

test("the email owner can reclaim a legacy pending account and replace its password", async () => {
  const user = await createPendingUser();
  await pool.query(
    "UPDATE password_credential SET password_hash = $1 WHERE user_id = $2",
    [await hashPassword("attacker password"), user.userId],
  );
  const old = await verification.issue(user.userId, user.identityId, 300);
  const issued = await verification.reissue(user.email.toUpperCase(), 300);
  assert.equal(issued.email, user.email);
  await verification.verify(issued.token, {
    displayName: "Actual owner",
    password: "owner password",
  });
  const saved = await pool.query(
    `SELECT u.status, u.display_name, pc.password_hash FROM app_user u
     JOIN password_credential pc ON pc.user_id = u.id WHERE u.id = $1`,
    [user.userId],
  );
  assert.equal(saved.rows[0].status, "active");
  assert.equal(saved.rows[0].display_name, "Actual owner");
  assert.equal(
    await verifyPassword("owner password", saved.rows[0].password_hash),
    true,
  );
  assert.equal(
    await verifyPassword("attacker password", saved.rows[0].password_hash),
    false,
  );
  assert.equal(
    await authentication.authenticate(user.email, "owner password"),
    user.userId,
  );
  await assert.rejects(
    authentication.authenticate(user.email, "attacker password"),
    AuthenticationFailedError,
  );
  await assert.rejects(
    verification.verify(old.token, details),
    VerificationUnavailableError,
  );
  await assert.rejects(
    verification.reissue(user.email, 300),
    VerificationUnavailableError,
  );
});

test("unexpected role assignments prevent verification without consuming the token", async () => {
  const user = await createPendingUser();
  await pool.query("INSERT INTO user_role (user_id, role_id) VALUES ($1, $2)", [
    user.userId,
    extraRoleId,
  ]);
  const issued = await verification.issue(user.userId, user.identityId, 300);
  await assert.rejects(
    verification.verify(issued.token, details),
    /unapproved role/,
  );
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
    await assert.rejects(
      verification.verify(issued.token, details),
      /not provisioned/,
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
  } finally {
    await pool.query("UPDATE role SET code = 'student' WHERE id = $1", [
      roleId,
    ]);
  }
  await verification.verify(issued.token, details);
});

test("one verified challenge makes other outstanding challenges unusable", async () => {
  const user = await createPendingUser();
  const first = await verification.issue(user.userId, user.identityId, 300);
  const second = await verification.issue(user.userId, user.identityId, 300);
  await verification.verify(first.token, details);
  await assert.rejects(
    verification.verify(second.token, details),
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
  await assert.rejects(
    verification.reissue(user.email, 300),
    VerificationUnavailableError,
  );
});
