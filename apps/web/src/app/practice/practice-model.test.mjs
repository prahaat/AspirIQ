import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getPracticeQuestions,
  SAMPLE_QUESTIONS,
  scoreSamplePractice,
} from "./practice-model.ts";

test("subject selection returns only matching synthetic questions", () => {
  const biologyQuestions = getPracticeQuestions("Biology");

  assert.equal(biologyQuestions.length, 2);
  assert.ok(biologyQuestions.every((question) => question.subject === "Biology"));
  assert.equal(getPracticeQuestions("All subjects").length, 4);
});

test("scoring counts skipped answers separately from accuracy", () => {
  const [physics, chemistry, biology] = SAMPLE_QUESTIONS;
  const result = scoreSamplePractice(
    [physics, chemistry, biology],
    {
      [physics.id]: physics.answerId,
      [chemistry.id]: "a",
    },
  );

  assert.equal(result.correctCount, 1);
  assert.equal(result.answeredCount, 2);
  assert.equal(result.skippedCount, 1);
  assert.equal(result.accuracyPercent, 50);
});

test("accuracy is unavailable when every question is skipped", () => {
  const result = scoreSamplePractice([SAMPLE_QUESTIONS[0]], {});

  assert.equal(result.accuracyPercent, null);
  assert.equal(result.skippedCount, 1);
});

test("invalid responses and empty sessions are rejected", () => {
  const question = SAMPLE_QUESTIONS[0];

  assert.throws(
    () => scoreSamplePractice([question], { [question.id]: "unknown" }),
    /Invalid response/,
  );
  assert.throws(
    () => scoreSamplePractice([question], { "unknown-question": "a" }),
    /outside this sample session/,
  );
  assert.throws(() => scoreSamplePractice([], {}), /must contain questions/);
});
