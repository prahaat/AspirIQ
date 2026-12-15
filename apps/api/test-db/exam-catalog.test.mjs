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

test("exam versions and curriculum nodes enforce scoped integrity", async () => {
  const exam = randomUUID();
  const firstVersion = randomUUID();
  const secondVersion = randomUUID();
  const subject = randomUUID();
  await client.query("INSERT INTO exam (id, code) VALUES ($1, $2)", [
    exam,
    "TEST_EXAM",
  ]);
  await client.query(
    "INSERT INTO exam_version (id, exam_id, version, title, locale) VALUES ($1, $2, 1, 'Test', 'en')",
    [firstVersion, exam],
  );
  // One draft per exam (migration 0007), so the second draft belongs to a
  // second exam; a second draft of the first exam is refused.
  const otherExam = randomUUID();
  await client.query("INSERT INTO exam (id, code) VALUES ($1, $2)", [
    otherExam,
    "TEST_EXAM_OTHER",
  ]);
  await client.query(
    "INSERT INTO exam_version (id, exam_id, version, title, locale) VALUES ($1, $2, 1, 'Test', 'en')",
    [secondVersion, otherExam],
  );
  await expectDatabaseError(
    "INSERT INTO exam_version (exam_id, version, title, locale) VALUES ($1, 2, 'Second draft', 'en')",
    [exam],
    "23505",
  );
  await client.query(
    "INSERT INTO exam_node (id, exam_version_id, node_type, code, name) VALUES ($1, $2, 'subject', 'PHYSICS', 'Physics')",
    [subject, firstVersion],
  );
  await expectDatabaseError(
    "INSERT INTO exam_version (exam_id, version, title, locale) VALUES ($1, 1, 'Duplicate', 'en')",
    [exam],
    "23505",
  );
  await expectDatabaseError(
    "INSERT INTO exam_node (exam_version_id, node_type, code, name) VALUES ($1, 'subject', 'PHYSICS', 'Duplicate')",
    [firstVersion],
    "23505",
  );
  await expectDatabaseError(
    "INSERT INTO exam_node (exam_version_id, parent_id, node_type, code, name) VALUES ($1, $2, 'topic', 'TOPIC', 'Topic')",
    [secondVersion, subject],
    "23503",
  );
  await expectDatabaseError(
    "UPDATE exam_node SET exam_version_id = $1 WHERE id = $2",
    [secondVersion, subject],
    "23514",
  );
  await expectDatabaseError(
    "UPDATE exam_version SET status = 'published' WHERE id = $1",
    [firstVersion],
    "23514",
  );
  await client.query(
    "UPDATE exam_version SET status = 'published', published_at = now() WHERE id = $1",
    [firstVersion],
  );
  await expectDatabaseError(
    "UPDATE exam_version SET title = 'Changed' WHERE id = $1",
    [firstVersion],
    "23514",
  );
  await expectDatabaseError(
    "DELETE FROM exam_version WHERE id = $1",
    [firstVersion],
    "23514",
  );
  await expectDatabaseError(
    "UPDATE exam_node SET name = 'Changed' WHERE id = $1",
    [subject],
    "23514",
  );
  await expectDatabaseError(
    "DELETE FROM exam_node WHERE id = $1",
    [subject],
    "23514",
  );
  await expectDatabaseError(
    "INSERT INTO exam_node (exam_version_id, node_type, code, name) VALUES ($1, 'topic', 'NEW', 'New')",
    [firstVersion],
    "23514",
  );
});

test("publication cannot race an uncommitted curriculum change", async () => {
  const setup = new pg.Client({ connectionString });
  const editor = new pg.Client({ connectionString });
  const publisher = new pg.Client({ connectionString });
  const exam = randomUUID();
  const version = randomUUID();
  await setup.connect();
  await editor.connect();
  await publisher.connect();
  try {
    await setup.query("INSERT INTO exam (id, code) VALUES ($1, $2)", [
      exam,
      `LOCK_${randomUUID().replaceAll("-", "").toUpperCase()}`,
    ]);
    await setup.query(
      "INSERT INTO exam_version (id, exam_id, version, title, locale) VALUES ($1, $2, 1, 'Test', 'en')",
      [version, exam],
    );
    await editor.query("BEGIN");
    await editor.query(
      "INSERT INTO exam_node (exam_version_id, node_type, code, name) VALUES ($1, 'subject', 'PHYSICS', 'Physics')",
      [version],
    );
    await publisher.query("BEGIN");
    await publisher.query("SET LOCAL lock_timeout = '250ms'");
    await assert.rejects(
      publisher.query(
        "UPDATE exam_version SET status = 'published', published_at = now() WHERE id = $1",
        [version],
      ),
      { code: "55P03" },
    );
  } finally {
    await publisher.query("ROLLBACK");
    await editor.query("ROLLBACK");
    await setup.query("DELETE FROM exam_version WHERE id = $1", [version]);
    await setup.query("DELETE FROM exam WHERE id = $1", [exam]);
    await publisher.end();
    await editor.end();
    await setup.end();
  }
});
