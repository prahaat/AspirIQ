import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getPracticeQuestions,
  getSampleRetryQuestions,
  hasPracticeResponse,
  SAMPLE_QUESTIONS,
  scoreSamplePractice,
} from "./practice-model.ts";

test("subject selection returns only matching synthetic questions", () => {
  const biologyQuestions = getPracticeQuestions("Biology");

  assert.equal(biologyQuestions.length, 2);
  assert.ok(biologyQuestions.every((question) => question.subject === "Biology"));
  assert.equal(getPracticeQuestions("Physics").length, 3);
  assert.equal(getPracticeQuestions("Chemistry").length, 2);
  assert.equal(getPracticeQuestions("All subjects").length, 7);
});

test("scoring counts skipped answers separately from accuracy", () => {
  const [physics, chemistry, multiCorrect] = SAMPLE_QUESTIONS;
  const result = scoreSamplePractice(
    [physics, chemistry, multiCorrect],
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

test("subject breakdown counts correct, incorrect and skipped answers per subject", () => {
  const result = scoreSamplePractice(SAMPLE_QUESTIONS, {
    "sample-physics-speed": "b",
    "sample-physics-force": "0",
    "sample-chemistry-oxygen": "a",
    "sample-chemistry-noble-gases": ["a", "c"],
  });

  assert.deepEqual(result.subjectBreakdown, [
    { subject: "Physics", correctCount: 1, incorrectCount: 1, skippedCount: 1, accuracyPercent: 50 },
    { subject: "Chemistry", correctCount: 1, incorrectCount: 1, skippedCount: 0, accuracyPercent: 50 },
    { subject: "Biology", correctCount: 0, incorrectCount: 0, skippedCount: 2, accuracyPercent: null },
  ]);
});

test("a single-subject sample shows only that subject", () => {
  const result = scoreSamplePractice(getPracticeQuestions("Biology"), {});
  assert.deepEqual(result.subjectBreakdown, [
    { subject: "Biology", correctCount: 0, incorrectCount: 0, skippedCount: 2, accuracyPercent: null },
  ]);
});

test("topic breakdown groups within subjects and excludes skips from accuracy", () => {
  const result = scoreSamplePractice(SAMPLE_QUESTIONS, {
    "sample-physics-speed": "b",
    "sample-physics-force": "0",
    "sample-chemistry-oxygen": "a",
  });

  assert.deepEqual(result.topicBreakdown, [
    { subject: "Physics", topic: "Motion and forces", correctCount: 1, incorrectCount: 1, skippedCount: 0, accuracyPercent: 50 },
    { subject: "Physics", topic: "Waves", correctCount: 0, incorrectCount: 0, skippedCount: 1, accuracyPercent: null },
    { subject: "Chemistry", topic: "Atoms and elements", correctCount: 0, incorrectCount: 1, skippedCount: 1, accuracyPercent: 0 },
    { subject: "Biology", topic: "Cell biology", correctCount: 0, incorrectCount: 0, skippedCount: 1, accuracyPercent: null },
    { subject: "Biology", topic: "Genetics", correctCount: 0, incorrectCount: 0, skippedCount: 1, accuracyPercent: null },
  ]);
});

test("identically named topics in different subjects remain separate", () => {
  const [physics, chemistry] = SAMPLE_QUESTIONS;
  const result = scoreSamplePractice(
    [{ ...physics, topic: "Shared" }, { ...chemistry, topic: "Shared" }],
    { [physics.id]: physics.answerId },
  );
  assert.deepEqual(result.topicBreakdown, [
    { subject: "Physics", topic: "Shared", correctCount: 1, incorrectCount: 0, skippedCount: 0, accuracyPercent: 100 },
    { subject: "Chemistry", topic: "Shared", correctCount: 0, incorrectCount: 0, skippedCount: 1, accuracyPercent: null },
  ]);
  assert.throws(
    () => scoreSamplePractice([{ ...physics, topic: " " }], {}),
    /Invalid topic/,
  );
});

test("retry sets separate incorrect answers from skips across question types", () => {
  const [physics, chemistry, multiCorrect] = SAMPLE_QUESTIONS;
  const numeric = SAMPLE_QUESTIONS.find((item) => item.type === "numerical");
  assert.ok(numeric);
  const questions = [physics, chemistry, multiCorrect, numeric];
  const result = scoreSamplePractice(questions, {
    [physics.id]: physics.answerId,
    [multiCorrect.id]: ["a"],
    [numeric.id]: "0",
  });

  const retry = getSampleRetryQuestions(questions, result);
  assert.deepEqual(retry.incorrect.map((question) => question.id), [
    multiCorrect.id,
    numeric.id,
  ]);
  assert.deepEqual(retry.skipped.map((question) => question.id), [chemistry.id]);

  const allCorrect = scoreSamplePractice([physics], {
    [physics.id]: physics.answerId,
  });
  assert.deepEqual(getSampleRetryQuestions([physics], allCorrect), {
    incorrect: [],
    skipped: [],
  });
  assert.throws(
    () => getSampleRetryQuestions([chemistry], allCorrect),
    /do not match/,
  );
  assert.throws(
    () => scoreSamplePractice([{ ...physics, explanation: " " }], {}),
    /Invalid explanation/,
  );
});

test("multi-correct preview scoring requires an exact answer match", () => {
  const question = SAMPLE_QUESTIONS.find(
    (item) => item.type === "multi-correct",
  );
  assert.ok(question);

  const exactMatch = scoreSamplePractice([question], {
    [question.id]: ["a", "c"],
  });
  assert.equal(exactMatch.correctCount, 1);
  assert.equal(exactMatch.accuracyPercent, 100);

  const reversedMatch = scoreSamplePractice([question], {
    [question.id]: ["c", "a"],
  });
  assert.equal(reversedMatch.correctCount, 1);

  const partialMatch = scoreSamplePractice([question], {
    [question.id]: ["a"],
  });
  assert.equal(partialMatch.correctCount, 0);
  assert.equal(partialMatch.answeredCount, 1);
  assert.equal(partialMatch.accuracyPercent, 0);

  const extraOption = scoreSamplePractice([question], {
    [question.id]: ["a", "b", "c"],
  });
  assert.equal(extraOption.correctCount, 0);
});

test("empty multi-select responses are skipped and duplicate options are rejected", () => {
  const question = SAMPLE_QUESTIONS.find(
    (item) => item.type === "multi-correct",
  );
  assert.ok(question);

  const result = scoreSamplePractice([question], {
    [question.id]: [],
  });
  assert.equal(hasPracticeResponse([]), false);
  assert.equal(result.answeredCount, 0);
  assert.equal(result.skippedCount, 1);

  assert.throws(
    () => scoreSamplePractice([question], { [question.id]: ["a", "a"] }),
    /Invalid response/,
  );
  assert.throws(
    () => scoreSamplePractice([{ ...question, answerIds: ["a"] }], {}),
    /Invalid options or answer/,
  );
});

test("assertion-reason samples validate statements and use single-choice scoring", () => {
  const question = SAMPLE_QUESTIONS.find(
    (item) => item.type === "assertion-reason",
  );
  assert.ok(question);

  const correct = scoreSamplePractice([question], {
    [question.id]: question.answerId,
  });
  assert.equal(correct.correctCount, 1);
  assert.equal(correct.answeredCount, 1);

  const incorrect = scoreSamplePractice([question], {
    [question.id]: "b",
  });
  assert.equal(incorrect.correctCount, 0);

  assert.throws(
    () => scoreSamplePractice([{ ...question, assertion: " " }], {}),
    /Invalid options or answer/,
  );
});

test("numerical samples require exact finite numeric input", () => {
  const question = SAMPLE_QUESTIONS.find((item) => item.type === "numerical");
  assert.ok(question);

  const correct = scoreSamplePractice([question], {
    [question.id]: "6",
  });
  assert.equal(correct.correctCount, 1);
  assert.equal(correct.outcomes[0].numericResponse, 6);

  const incorrect = scoreSamplePractice([question], {
    [question.id]: "6.01",
  });
  assert.equal(incorrect.correctCount, 0);

  const skipped = scoreSamplePractice([question], {
    [question.id]: "  ",
  });
  assert.equal(hasPracticeResponse("  "), false);
  assert.equal(skipped.answeredCount, 0);
  assert.equal(skipped.skippedCount, 1);

  assert.throws(
    () => scoreSamplePractice([question], { [question.id]: "6 N" }),
    /Invalid response/,
  );
  assert.throws(
    () =>
      scoreSamplePractice([{ ...question, answerValue: Number.POSITIVE_INFINITY }], {}),
    /Invalid answer/,
  );
});

test("invalid responses and empty sessions are rejected", () => {
  const question = SAMPLE_QUESTIONS[0];

  assert.throws(
    () => scoreSamplePractice([question], { [question.id]: "unknown" }),
    /Invalid response/,
  );
  assert.throws(
    () => scoreSamplePractice([question], { [question.id]: ["a"] }),
    /Invalid response/,
  );
  assert.throws(
    () => scoreSamplePractice([question], { "unknown-question": "a" }),
    /outside this sample session/,
  );
  assert.throws(() => scoreSamplePractice([], {}), /must contain questions/);
});
