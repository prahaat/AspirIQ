import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import {
  QuestionDraftConflictError,
  QuestionDraftRepository,
} from "../dist/features/question-bank/question-drafts.js";
import {
  QuestionDraftAccessError,
  requireQuestionAuthorAccess,
} from "../dist/features/question-bank/question-author-access.js";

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
const otherExamId = randomUUID();
const authorId = randomUUID();
const otherAuthorId = randomUUID();
const disabledAuthorId = randomUUID();
const noRoleId = randomUUID();
const globalAuthorId = randomUUID();
const roleId = randomUUID();
let permissionId;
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
  await pool.query("INSERT INTO exam (id, code) VALUES ($1, $2)", [
    otherExamId,
    `${code}_OTHER`,
  ]);
  await pool.query(
    "INSERT INTO app_user (id, display_name, status) VALUES ($1, 'Author', 'active'), ($2, 'Other', 'active'), ($3, 'Disabled', 'disabled'), ($4, 'No role', 'active'), ($5, 'Global', 'active')",
    [authorId, otherAuthorId, disabledAuthorId, noRoleId, globalAuthorId],
  );
  await pool.query("INSERT INTO role (id, code) VALUES ($1, $2)", [
    roleId,
    code,
  ]);
  // Migration 0009 seeds `question.author`; use that row, never delete it.
  const seeded = await pool.query(
    "SELECT id FROM permission WHERE code = 'question.author'",
  );
  permissionId = seeded.rows[0].id;
  await pool.query(
    "INSERT INTO role_permission (role_id, permission_id) VALUES ($1, $2)",
    [roleId, permissionId],
  );
  await pool.query(
    "INSERT INTO user_role (user_id, role_id, scope_type, scope_id) VALUES ($1, $4, 'exam', $5), ($2, $4, 'exam', $6), ($3, $4, 'exam', $5)",
    [authorId, otherAuthorId, disabledAuthorId, roleId, examId, otherExamId],
  );
  await pool.query("INSERT INTO user_role (user_id, role_id) VALUES ($1, $2)", [
    globalAuthorId,
    roleId,
  ]);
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
    await pool.query("DELETE FROM user_role WHERE role_id = $1", [roleId]);
    await pool.query("DELETE FROM role_permission WHERE role_id = $1", [
      roleId,
    ]);
    await pool.query("DELETE FROM role WHERE id = $1", [roleId]);
    await pool.query("DELETE FROM exam WHERE id IN ($1, $2)", [
      examId,
      otherExamId,
    ]);
    await pool.query("DELETE FROM app_user WHERE id IN ($1, $2, $3, $4, $5)", [
      authorId,
      otherAuthorId,
      disabledAuthorId,
      noRoleId,
      globalAuthorId,
    ]);
  } finally {
    await pool.end();
  }
});

test("create persists validated draft and separate answer key", async () => {
  receipt = await repository.create(authorId, {
    examId,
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
    repository.update(authorId, receipt.versionId, 1, first),
    repository.update(authorId, receipt.versionId, 1, second),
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
    repository.create(authorId, {
      examId,
      stableCode: "ROLLBACK",
      ...draft,
      content: { ...draft.content, stem: "\u0000" },
    }),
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
      repository.update(authorId, receipt.versionId, 2, {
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

test("wrong exam, disabled, missing and revoked authors cannot mutate drafts", async () => {
  for (const actor of [
    otherAuthorId,
    disabledAuthorId,
    noRoleId,
    globalAuthorId,
    randomUUID(),
  ]) {
    await assert.rejects(
      repository.create(actor, {
        examId,
        stableCode: `DENIED_${actor}`,
        ...draft,
      }),
      QuestionDraftAccessError,
    );
    await assert.rejects(
      repository.update(actor, receipt.versionId, 2, draft),
      QuestionDraftAccessError,
    );
  }
  await assert.rejects(
    repository.update(otherAuthorId, randomUUID(), 2, draft),
    QuestionDraftAccessError,
  );
  await pool.query(
    "DELETE FROM user_role WHERE user_id = $1 AND role_id = $2",
    [authorId, roleId],
  );
  try {
    await assert.rejects(
      repository.update(authorId, receipt.versionId, 2, draft),
      QuestionDraftAccessError,
    );
  } finally {
    await pool.query(
      "INSERT INTO user_role (user_id, role_id, scope_type, scope_id) VALUES ($1, $2, 'exam', $3)",
      [authorId, roleId, examId],
    );
  }
  const saved = await pool.query(
    "SELECT revision FROM question_version WHERE id = $1",
    [receipt.versionId],
  );
  assert.equal(saved.rows[0].revision, 2);
});

test("author grants cannot be revoked while a draft write is authorized", async () => {
  const writer = await pool.connect();
  const revoker = await pool.connect();
  try {
    await writer.query("BEGIN");
    await requireQuestionAuthorAccess(writer, authorId, examId);
    await revoker.query("BEGIN");
    await revoker.query("SET LOCAL lock_timeout = '250ms'");
    await assert.rejects(
      revoker.query(
        "DELETE FROM user_role WHERE user_id = $1 AND role_id = $2",
        [authorId, roleId],
      ),
      { code: "55P03" },
    );
  } finally {
    await revoker.query("ROLLBACK");
    await writer.query("ROLLBACK");
    revoker.release();
    writer.release();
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
