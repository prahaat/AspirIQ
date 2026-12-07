import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  createLocalPracticeSnapshot,
  loadLocalPracticeHistory,
  loadLocalPracticeQuestions,
  saveLocalPracticeAttempt,
} from "./localPractice.ts";
import { scoreStandaloneAttempt } from "./scoring.ts";
import { importSyntheticQuestions } from "../storage/syntheticQuestions.ts";

function openTestDatabase(path = ":memory:") {
  const sqlite = new DatabaseSync(path);
  const database = {
    execSync(sql) {
      sqlite.exec(sql);
    },
    getAllSync(sql, ...params) {
      return sqlite.prepare(sql).all(...params);
    },
    runSync(sql, ...params) {
      return sqlite.prepare(sql).run(...params);
    },
    getFirstSync(sql, ...params) {
      return sqlite.prepare(sql).get(...params) ?? null;
    },
  };
  return { sqlite, database };
}

test("loads the synthetic question catalog and requires explicit unverified opt-in", () => {
  const { sqlite, database } = openTestDatabase();
  try {
    importSyntheticQuestions(database);
    const questions = loadLocalPracticeQuestions(database);
    assert.equal(questions.length, 2);
    assert.ok(questions.every((question) => question.rights === "permitted"));
    assert.ok(
      questions.every((question) => question.reviewStatus === "pending"),
    );
    assert.throws(
      () => createLocalPracticeSnapshot(questions, false),
      /No eligible questions/,
    );
    assert.equal(
      createLocalPracticeSnapshot(questions, true).questions.length,
      questions.length,
    );
  } finally {
    sqlite.close();
  }
});

test("persists unofficial attempts across reopen and rejects duplicate attempts", () => {
  const directory = mkdtempSync(join(tmpdir(), "aspiriq-local-practice-"));
  const path = join(directory, "practice.db");
  try {
    let snapshot;
    let responses;
    let result;
    const first = openTestDatabase(path);
    try {
      importSyntheticQuestions(first.database);
      const questions = loadLocalPracticeQuestions(first.database);
      snapshot = createLocalPracticeSnapshot(questions, true);
      responses = snapshot.questions.map((question) => ({
        questionId: question.id,
        optionId: question.correctOptionId,
      }));
      result = scoreStandaloneAttempt(snapshot, responses);
      saveLocalPracticeAttempt(first.database, {
        id: "attempt-1",
        createdAt: "2026-12-07T10:00:00.000Z",
        snapshot,
        responses,
        result,
      });
    } finally {
      first.sqlite.close();
    }

    const reopened = openTestDatabase(path);
    try {
      assert.deepEqual(loadLocalPracticeHistory(reopened.database), [
        {
          id: "attempt-1",
          createdAt: "2026-12-07T10:00:00.000Z",
          questionCount: 2,
          correctCount: 2,
          incorrectCount: 0,
          skippedCount: 0,
          containsUnverified: true,
        },
      ]);
      const stored = reopened.sqlite
        .prepare(
          "SELECT snapshot_json, responses_json, result_json FROM standalone_practice_attempts WHERE id = ?",
        )
        .get("attempt-1");
      assert.deepEqual(JSON.parse(stored.snapshot_json), snapshot);
      assert.deepEqual(JSON.parse(stored.responses_json), responses);
      assert.deepEqual(JSON.parse(stored.result_json), result);
      assert.throws(
        () =>
          saveLocalPracticeAttempt(reopened.database, {
            id: "attempt-1",
            createdAt: "2026-12-07T10:01:00.000Z",
            snapshot,
            responses,
            result,
          }),
        /UNIQUE constraint failed/,
      );
      assert.equal(loadLocalPracticeHistory(reopened.database).length, 1);
      assert.throws(
        () => loadLocalPracticeHistory(reopened.database, 0),
        /limit/,
      );
    } finally {
      reopened.sqlite.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
