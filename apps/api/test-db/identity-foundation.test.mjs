import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required for database tests");
const database = new URL(connectionString).pathname.slice(1);
if (!/^aspiriq_test_[a-z0-9_]+$/.test(database)) {
  throw new Error("Database tests require an aspiriq_test_* database");
}

const client = new pg.Client({ connectionString });

before(async () => {
  await client.connect();
  await client.query("BEGIN");
});

after(async () => {
  try {
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
});

async function expectDatabaseError(sql, parameters, code) {
  await client.query("SAVEPOINT expected_failure");
  try {
    await assert.rejects(client.query(sql, parameters), { code });
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT expected_failure");
    await client.query("RELEASE SAVEPOINT expected_failure");
  }
}

test("identity records enforce unique ownership and case-insensitive emails", async () => {
  const firstUser = randomUUID();
  const secondUser = randomUUID();
  await client.query(
    "INSERT INTO app_user (id, display_name) VALUES ($1, 'First'), ($2, 'Second')",
    [firstUser, secondUser],
  );
  await client.query(
    "INSERT INTO user_identity (user_id, provider, provider_subject, email) VALUES ($1, 'password', 'first@example.test', 'First@example.test')",
    [firstUser],
  );
  await expectDatabaseError(
    "INSERT INTO user_identity (user_id, provider, provider_subject, email) VALUES ($1, 'password', 'second@example.test', 'first@example.test')",
    [secondUser],
    "23505",
  );
  await client.query(
    "INSERT INTO password_credential (user_id, password_hash) VALUES ($1, 'scrypt$test')",
    [firstUser],
  );
  await expectDatabaseError(
    "INSERT INTO password_credential (user_id, password_hash) VALUES ($1, 'scrypt$duplicate')",
    [firstUser],
    "23505",
  );
});

test("RBAC assignments enforce valid and non-duplicate scopes", async () => {
  const userId = randomUUID();
  const roleId = randomUUID();
  await client.query(
    "INSERT INTO app_user (id, display_name) VALUES ($1, 'RBAC test')",
    [userId],
  );
  await client.query("INSERT INTO role (id, code) VALUES ($1, $2)", [
    roleId,
    `test_${roleId}`,
  ]);
  await client.query(
    "INSERT INTO user_role (user_id, role_id) VALUES ($1, $2)",
    [userId, roleId],
  );
  await expectDatabaseError(
    "INSERT INTO user_role (user_id, role_id) VALUES ($1, $2)",
    [userId, roleId],
    "23505",
  );
  await expectDatabaseError(
    "INSERT INTO user_role (user_id, role_id, scope_type) VALUES ($1, $2, 'exam')",
    [userId, roleId],
    "23514",
  );
  const examId = randomUUID();
  await client.query(
    "INSERT INTO user_role (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'exam', $3)",
    [userId, roleId, examId],
  );
  await expectDatabaseError(
    "INSERT INTO user_role (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'exam', $3)",
    [userId, roleId, examId],
    "23505",
  );
});
