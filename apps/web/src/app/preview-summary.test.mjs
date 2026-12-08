import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeSampleAttempts } from "./preview-summary.ts";

test("empty preview session has no accuracy", () => {
  assert.deepEqual(summarizeSampleAttempts([]), {
    attemptsCompleted: 0,
    questionsAnswered: 0,
    correctAnswers: 0,
    accuracyPercent: null,
  });
});

test("dashboard accuracy is weighted across answered questions", () => {
  const summary = summarizeSampleAttempts([
    { questionCount: 4, answeredCount: 3, correctCount: 2 },
    { questionCount: 2, answeredCount: 2, correctCount: 1 },
  ]);

  assert.equal(summary.attemptsCompleted, 2);
  assert.equal(summary.questionsAnswered, 5);
  assert.equal(summary.correctAnswers, 3);
  assert.equal(summary.accuracyPercent, 60);
});

test("all-skipped attempts count as completed without inventing accuracy", () => {
  const summary = summarizeSampleAttempts([
    { questionCount: 2, answeredCount: 0, correctCount: 0 },
  ]);

  assert.equal(summary.attemptsCompleted, 1);
  assert.equal(summary.accuracyPercent, null);
});

test("invalid attempt summaries are rejected", () => {
  assert.throws(
    () =>
      summarizeSampleAttempts([
        { questionCount: 2, answeredCount: 1, correctCount: 2 },
      ]),
    /Invalid sample attempt summary/,
  );
});
