import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import {
  QuestionDraftConflictError,
  QuestionDraftRepository,
} from "../dist/questions/question-drafts.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString)
  throw new Error("DATABASE_URL is required for database tests");
const database = new URL(connectionString).pathname.slice(1);
if (!/^aspiriq_test_[a-z0-9_]+$/.test(database)) {
  throw new Error("Database tests require an aspiriq_test_* database");
}

const pool = new pg.Pool({ connectionString });
const repository = new QuestionDraftRepository(pool);
const examId = randomUUID();
const authorId = randomUUID();
const code = `DRAFT_${randomUUID().replaceAll("-", "").toUpperCase()}`;
const draft = {
  content: {
    stem: "Original question",
    options: [
      { id: "a", text: "First" },
      { id: "b", text: "Second" },
    ],
  },
  answerKey: { correctOptionId: "a" },
};
let receipt;

before(async () => {
  await pool.query("INSERT INTO exam (id, code) VALUES ($1, $2)", [
    examId,
    code,
  ]);
  await pool.query(
    "INSERT INTO app_user (id, display_name) VALUES ($1, 'Author')",
    [authorId],
  );
});

after(async () => {
  try {
    await pool.query(
      "DELETE FROM question_answer_key WHERE question_version_id IN (SELECT id FROM question_version WHERE question_id IN (SELECT id FROM question WHERE exam_id = $1))",
      [examId],
    );
    await pool.query(
      "DELETE FROM question_version WHERE question_id IN (SELECT id FROM question WHERE exam_id = $1)",
      [examId],
    );
    await pool.query("DELETE FROM question WHERE exam_id = $1", [examId]);
    await pool.query("DELETE FROM exam WHERE id = $1", [examId]);
    await pool.query("DELETE FROM app_user WHERE id = $1", [authorId]);
  } finally {
    await pool.end();
  }
});

test("create persists validated draft and separate answer key", async () => {
  receipt = await repository.create({
    examId,
    authorId,
    stableCode: "Q1",
    ...draft,
  });
  assert.equal(receipt.revision, 1);
  const result = await pool.query(
    "SELECT q.stem, q.options_json, k.answer_json FROM question_version q JOIN question_answer_key k ON k.question_version_id = q.id WHERE q.id = $1",
    [receipt.versionId],
  );
  assert.equal(result.rows[0].stem, draft.content.stem);
  assert.deepEqual(result.rows[0].options_json, draft.content.options);
  assert.deepEqual(result.rows[0].answer_json, draft.answerKey);
});

test("concurrent edits reject stale revision without overwriting", async () => {
  const first = { ...draft, content: { ...draft.content, stem: "First edit" } };
  const second = {
    ...draft,
    content: { ...draft.content, stem: "Second edit" },
    answerKey: { correctOptionId: "b" },
  };
  const results = await Promise.allSettled([
    repository.update(receipt.versionId, 1, first),
    repository.update(receipt.versionId, 1, second),
  ]);
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
  const failure = results.find((item) => item.status === "rejected");
  assert.ok(failure.reason instanceof QuestionDraftConflictError);
  const saved = await pool.query(
    "SELECT q.revision, q.stem, k.answer_json FROM question_version q JOIN question_answer_key k ON k.question_version_id = q.id WHERE q.id = $1",
    [receipt.versionId],
  );
  assert.equal(saved.rows[0].revision, 2);
  const expected = saved.rows[0].stem === "First edit" ? first : second;
  assert.equal(saved.rows[0].stem, expected.content.stem);
  assert.deepEqual(saved.rows[0].answer_json, expected.answerKey);
});

test("a failed create leaves no question row", async () => {
  await assert.rejects(
    repository.create({
      examId,
      authorId: randomUUID(),
      stableCode: "ROLLBACK",
      ...draft,
    }),
    { code: "23503" },
  );
  const result = await pool.query(
    "SELECT id FROM question WHERE exam_id = $1 AND stable_code = 'ROLLBACK'",
    [examId],
  );
  assert.equal(result.rowCount, 0);
});

test("a missing answer key rolls back the content edit", async () => {
  const removed = await pool.query(
    "DELETE FROM question_answer_key WHERE question_version_id = $1 RETURNING answer_json",
    [receipt.versionId],
  );
  try {
    await assert.rejects(
      repository.update(receipt.versionId, 2, {
        ...draft,
        content: { ...draft.content, stem: "Must not persist" },
      }),
      /answer key is missing/,
    );
    const saved = await pool.query(
      "SELECT revision, stem FROM question_version WHERE id = $1",
      [receipt.versionId],
    );
    assert.equal(saved.rows[0].revision, 2);
    assert.notEqual(saved.rows[0].stem, "Must not persist");
  } finally {
    await pool.query(
      "INSERT INTO question_answer_key (question_version_id, answer_json) VALUES ($1, $2::jsonb)",
      [receipt.versionId, JSON.stringify(removed.rows[0].answer_json)],
    );
  }
});

test("draft storage cannot publish a question by changing its status", async () => {
  await assert.rejects(
    pool.query(
      "UPDATE question_version SET status = 'published' WHERE id = $1",
      [receipt.versionId],
    ),
    { code: "23514" },
  );
});
