import assert from "node:assert/strict";
import { test } from "node:test";
import {
  QuestionDraftConflictError,
  QuestionDraftRepository,
} from "../dist/features/question-bank/question-drafts.js";
import { QuestionDraftAccessError } from "../dist/features/question-bank/question-author-access.js";

const draft = {
  content: {
    stem: "A question",
    options: [
      { id: "a", text: "First" },
      { id: "b", text: "Second" },
    ],
  },
  answerKey: { correctOptionId: "a" },
};

function fakePool(results) {
  const calls = [];
  let released;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
        return {};
      }
      const next = results.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    release(discard) {
      released = discard;
    },
  };
  return {
    pool: { connect: async () => client },
    calls,
    wasDiscarded: () => released,
  };
}

test("create validates and atomically stores content and answer key separately", async () => {
  const fake = fakePool([
    { rowCount: 1 },
    { rows: [{ id: "question" }] },
    { rows: [{ id: "version", revision: 1 }] },
    { rowCount: 1 },
  ]);
  const repository = new QuestionDraftRepository(fake.pool);
  const receipt = await repository.create("author", {
    examId: "exam",
    stableCode: "Q1",
    ...draft,
  });
  assert.deepEqual(receipt, {
    questionId: "question",
    versionId: "version",
    revision: 1,
  });
  assert.equal(fake.calls[0].sql, "BEGIN");
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
  assert.equal(fake.calls[3].params[2].includes("correctOptionId"), false);
  assert.deepEqual(JSON.parse(fake.calls[4].params[1]), draft.answerKey);
  assert.equal(fake.calls[3].params[3], "author");
  assert.equal(fake.wasDiscarded(), false);
});

test("invalid drafts and revisions fail before acquiring a connection", async () => {
  const repository = new QuestionDraftRepository({
    connect: () => {
      throw new Error("should not connect");
    },
  });
  await assert.rejects(
    repository.create("author", {
      examId: "exam",
      stableCode: "Q1",
      ...draft,
      answerKey: { correctOptionId: "missing" },
    }),
    /answer key/,
  );
  await assert.rejects(
    repository.update("author", "version", 0, draft),
    /revision/,
  );
});

test("update changes a draft and key in one transaction", async () => {
  const fake = fakePool([
    { rows: [{ exam_id: "exam" }] },
    { rowCount: 1 },
    { rowCount: 1 },
    { rows: [{ question_id: "question", revision: 2 }] },
    { rowCount: 1 },
  ]);
  const receipt = await new QuestionDraftRepository(fake.pool).update(
    "author",
    "version",
    1,
    draft,
  );
  assert.equal(receipt.revision, 2);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("stale updates and missing keys roll back", async () => {
  const stale = fakePool([
    { rows: [{ exam_id: "exam" }] },
    { rowCount: 1 },
    { rowCount: 1 },
    { rows: [] },
  ]);
  await assert.rejects(
    new QuestionDraftRepository(stale.pool).update(
      "author",
      "version",
      1,
      draft,
    ),
    QuestionDraftConflictError,
  );
  assert.equal(stale.calls.at(-1).sql, "ROLLBACK");

  const missingKey = fakePool([
    { rows: [{ exam_id: "exam" }] },
    { rowCount: 1 },
    { rowCount: 1 },
    { rows: [{ question_id: "question", revision: 2 }] },
    { rowCount: 0 },
  ]);
  await assert.rejects(
    new QuestionDraftRepository(missingKey.pool).update(
      "author",
      "version",
      1,
      draft,
    ),
    /answer key is missing/,
  );
  assert.equal(missingKey.calls.at(-1).sql, "ROLLBACK");
});

test("database errors roll back the entire create", async () => {
  const fake = fakePool([
    { rowCount: 1 },
    { rows: [{ id: "question" }] },
    new Error("failure"),
  ]);
  await assert.rejects(
    new QuestionDraftRepository(fake.pool).create("author", {
      examId: "exam",
      stableCode: "Q1",
      ...draft,
    }),
    /failure/,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});

test("validated values cannot change while the database connection is pending", async () => {
  const fake = fakePool([
    { rowCount: 1 },
    { rows: [{ id: "question" }] },
    { rows: [{ id: "version", revision: 1 }] },
    { rowCount: 1 },
  ]);
  const input = {
    examId: "exam",
    stableCode: "Q1",
    content: {
      stem: draft.content.stem,
      options: draft.content.options.map((option) => ({ ...option })),
    },
    answerKey: { ...draft.answerKey },
  };
  const pending = new QuestionDraftRepository(fake.pool).create(
    "author",
    input,
  );
  input.content.options[0].text = "";
  input.answerKey.correctOptionId = "missing";
  await pending;
  assert.equal(JSON.parse(fake.calls[3].params[2])[0].text, "First");
  assert.equal(JSON.parse(fake.calls[4].params[1]).correctOptionId, "a");
});

test("rollback failure is surfaced and the connection is discarded", async () => {
  let discarded = false;
  const repository = new QuestionDraftRepository({
    connect: async () => ({
      query: async (sql) => {
        if (sql === "BEGIN") return {};
        throw new Error(
          sql === "ROLLBACK" ? "rollback failed" : "write failed",
        );
      },
      release: (value) => {
        discarded = value;
      },
    }),
  });
  await assert.rejects(
    repository.create("author", {
      examId: "exam",
      stableCode: "Q1",
      ...draft,
    }),
    (error) =>
      error instanceof AggregateError &&
      error.errors.map((item) => item.message).join(",") ===
        "write failed,rollback failed",
  );
  assert.equal(discarded, true);
});

test("unauthorized and missing drafts fail without mutation", async () => {
  const deniedCreate = fakePool([{ rowCount: 0 }]);
  await assert.rejects(
    new QuestionDraftRepository(deniedCreate.pool).create("author", {
      examId: "exam",
      stableCode: "Q1",
      ...draft,
    }),
    QuestionDraftAccessError,
  );
  assert.equal(deniedCreate.calls.at(-1).sql, "ROLLBACK");
  assert.equal(deniedCreate.calls.length, 3);

  const missing = fakePool([{ rows: [] }]);
  await assert.rejects(
    new QuestionDraftRepository(missing.pool).update(
      "author",
      "missing",
      1,
      draft,
    ),
    QuestionDraftAccessError,
  );
  assert.equal(missing.calls.at(-1).sql, "ROLLBACK");

  const deniedUpdate = fakePool([
    { rows: [{ exam_id: "actual-exam" }] },
    { rowCount: 0 },
  ]);
  await assert.rejects(
    new QuestionDraftRepository(deniedUpdate.pool).update(
      "author",
      "version",
      1,
      draft,
    ),
    QuestionDraftAccessError,
  );
  assert.deepEqual(deniedUpdate.calls[2].params, [
    "author",
    "actual-exam",
    ["question.author"],
  ]);
  assert.equal(deniedUpdate.calls[1].sql.includes("FOR UPDATE"), false);
  assert.equal(deniedUpdate.calls.at(-1).sql, "ROLLBACK");
});

test("draft moved out of the authorized exam cannot be updated", async () => {
  const fake = fakePool([
    { rows: [{ exam_id: "exam" }] },
    { rowCount: 1 },
    { rowCount: 0 },
  ]);
  await assert.rejects(
    new QuestionDraftRepository(fake.pool).update(
      "author",
      "version",
      1,
      draft,
    ),
    QuestionDraftAccessError,
  );
  assert.deepEqual(fake.calls[3].params, ["version", "exam"]);
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});
