import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { selectPracticeQuestions } from "../practice/eligibility.ts";
import {
  createStandaloneTestSnapshot,
  scoreStandaloneAttempt,
} from "../practice/scoring.ts";
import {
  ensureSyntheticQuestions,
  importSyntheticQuestions,
} from "./syntheticQuestions.ts";

function openTestDatabase(failOnAnswer = false) {
  const sqlite = new DatabaseSync(":memory:");
  let answerCount = 0;
  const db = {
    execSync(sql) {
      sqlite.exec(sql);
    },
    getFirstSync(sql) {
      return sqlite.prepare(sql).get() ?? null;
    },
    runSync(sql, ...params) {
      if (sql.includes("INSERT INTO synthetic_answer_keys")) {
        answerCount++;
        if (failOnAnswer && answerCount === 2) throw new Error("write failed");
      }
      return sqlite.prepare(sql).run(...params);
    },
  };
  return { sqlite, db };
}

test("stores structured questions and keys with source attribution, pending review and opt-in eligibility", () => {
  const { sqlite, db } = openTestDatabase();
  try {
    importSyntheticQuestions(db);
    const records = sqlite
      .prepare(
        `SELECT q.id, q.version_id AS versionId, q.prompt,
                q.review_status AS reviewStatus, q.rights, s.title, s.attribution, s.license,
                k.option_id AS correctOptionId
         FROM synthetic_questions q
         JOIN synthetic_sources s ON s.id = q.source_id
         JOIN synthetic_answer_keys k ON k.version_id = q.version_id
         ORDER BY q.id`,
      )
      .all();
    assert.equal(records.length, 2);
    assert.ok(
      records.every((row) => row.prompt && row.attribution && row.license),
    );
    assert.ok(records.every((row) => row.reviewStatus === "pending"));
    assert.deepEqual(selectPracticeQuestions(records).questions, []);

    const candidates = records.map((row) => ({
      ...row,
      optionIds: sqlite
        .prepare(
          "SELECT option_id FROM synthetic_options WHERE version_id = ? ORDER BY position",
        )
        .all(row.versionId)
        .map((option) => option.option_id),
      correctUnits: 1,
      incorrectPenaltyUnits: 0,
    }));
    const snapshot = createStandaloneTestSnapshot(candidates, 1, true);
    const result = scoreStandaloneAttempt(
      snapshot,
      candidates.map((question) => ({
        questionId: question.id,
        optionId: question.correctOptionId,
      })),
    );
    assert.equal(result.correctCount, 2);
    assert.equal(result.authority, "unofficial");
    assert.equal(result.containsUnverified, true);
    assert.ok(
      result.questions.every((row) => row.verification === "unverified"),
    );
  } finally {
    sqlite.close();
  }
});

test("rolls back the entire import if a write fails", () => {
  const { sqlite, db } = openTestDatabase(true);
  try {
    sqlite.exec(
      "CREATE TABLE existing_data (value TEXT); INSERT INTO existing_data VALUES ('preserve')",
    );
    assert.throws(() => importSyntheticQuestions(db), /write failed/);
    assert.equal(
      sqlite.prepare("SELECT value FROM existing_data").get().value,
      "preserve",
    );
    assert.equal(
      sqlite
        .prepare(
          "SELECT count(*) AS count FROM sqlite_master WHERE name LIKE 'synthetic_%'",
        )
        .get().count,
      0,
    );
  } finally {
    sqlite.close();
  }
});

test("re-import rejects duplicates without changing existing data", () => {
  const { sqlite, db } = openTestDatabase();
  try {
    importSyntheticQuestions(db);
    const before = sqlite
      .prepare("SELECT * FROM synthetic_questions ORDER BY id")
      .all();
    assert.throws(
      () => importSyntheticQuestions(db),
      /UNIQUE constraint failed/,
    );
    assert.deepEqual(
      sqlite.prepare("SELECT * FROM synthetic_questions ORDER BY id").all(),
      before,
    );
  } finally {
    sqlite.close();
  }
});

test("ensure imports synthetic questions only once", () => {
  const { sqlite, db } = openTestDatabase();
  try {
    ensureSyntheticQuestions(db);
    ensureSyntheticQuestions(db);
    assert.equal(
      sqlite.prepare("SELECT count(*) AS count FROM synthetic_questions").get()
        .count,
      2,
    );
  } finally {
    sqlite.close();
  }
});
