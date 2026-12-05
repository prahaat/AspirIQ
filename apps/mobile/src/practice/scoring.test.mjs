import assert from "node:assert/strict";
import test from "node:test";
import {
  createStandaloneTestSnapshot,
  scoreStandaloneAttempt,
} from "./scoring.ts";

function candidate(id, overrides = {}) {
  return {
    id,
    versionId: `${id}-v1`,
    reviewStatus: "approved",
    rights: "permitted",
    optionIds: ["a", "b", "c"],
    correctOptionId: "a",
    correctUnits: 4,
    incorrectPenaltyUnits: 1,
    ...overrides,
  };
}

test("scores correct, incorrect and skipped responses deterministically", () => {
  const snapshot = createStandaloneTestSnapshot(
    [
      candidate("q1"),
      candidate("q2", { incorrectPenaltyUnits: 2 }),
      candidate("q3"),
    ],
    2,
  );
  const responses = [
    { questionId: "q3", optionId: null },
    { questionId: "q2", optionId: "b" },
    { questionId: "q1", optionId: "a" },
  ];
  const expected = {
    authority: "unofficial",
    scoringVersion: "standalone-single-choice-v1",
    unitsPerMark: 2,
    containsUnverified: false,
    correctCount: 1,
    incorrectCount: 1,
    skippedCount: 1,
    accuracy: { correct: 1, answered: 2 },
    positiveUnits: 4,
    penaltyUnits: 2,
    scoreUnits: 2,
    questions: [
      {
        questionId: "q1",
        verification: "approved",
        outcome: "correct",
        scoreUnits: 4,
      },
      {
        questionId: "q2",
        verification: "approved",
        outcome: "incorrect",
        scoreUnits: -2,
      },
      {
        questionId: "q3",
        verification: "approved",
        outcome: "skipped",
        scoreUnits: 0,
      },
    ],
  };
  assert.deepEqual(scoreStandaloneAttempt(snapshot, responses), expected);
  assert.deepEqual(scoreStandaloneAttempt(snapshot, responses), expected);
});

test("eligibility filters rights and review status and opt-in labels the result and question", () => {
  const candidates = [
    candidate("approved"),
    candidate("pending", { reviewStatus: "pending" }),
    candidate("rejected", { reviewStatus: "rejected" }),
    candidate("unknown", { rights: "unknown" }),
  ];
  assert.deepEqual(
    createStandaloneTestSnapshot(candidates, 1).questions.map((q) => q.id),
    ["approved"],
  );
  const snapshot = createStandaloneTestSnapshot(candidates, 1, true);
  const result = scoreStandaloneAttempt(snapshot, [
    { questionId: "approved", optionId: "a" },
    { questionId: "pending", optionId: "a" },
  ]);
  assert.equal(result.authority, "unofficial");
  assert.equal(result.containsUnverified, true);
  assert.equal(result.questions[1].verification, "unverified");
  assert.equal(candidates[1].reviewStatus, "pending");
  assert.throws(
    () => createStandaloneTestSnapshot([candidates[1]], 1),
    /No eligible/,
  );
});

test("retains question versions, keys, marks and labels despite later source changes", () => {
  const original = candidate("q", { reviewStatus: "pending" });
  const snapshot = createStandaloneTestSnapshot([original], 1, true);
  original.reviewStatus = "approved";
  original.versionId = "q-v2";
  original.optionIds[0] = "changed";
  original.correctOptionId = "b";
  original.correctUnits = 10;
  assert.equal(snapshot.questions[0].versionId, "q-v1");
  const result = scoreStandaloneAttempt(snapshot, [
    { questionId: "q", optionId: "a" },
  ]);
  assert.equal(result.scoreUnits, 4);
  assert.equal(result.containsUnverified, true);
  assert.equal(Object.isFrozen(snapshot.questions[0].optionIds), true);
});

test("all skips have unavailable accuracy and zero marks", () => {
  const snapshot = createStandaloneTestSnapshot([candidate("q")], 1);
  const result = scoreStandaloneAttempt(snapshot, [
    { questionId: "q", optionId: null },
  ]);
  assert.equal(result.accuracy, null);
  assert.equal(result.scoreUnits, 0);
  assert.equal(result.skippedCount, 1);
});

test("a zero penalty is represented as zero, not negative zero", () => {
  const snapshot = createStandaloneTestSnapshot(
    [candidate("q", { incorrectPenaltyUnits: 0 })],
    1,
  );
  const result = scoreStandaloneAttempt(snapshot, [
    { questionId: "q", optionId: "b" },
  ]);
  assert.equal(result.questions[0].scoreUnits, 0);
  assert.deepEqual(result.accuracy, { correct: 0, answered: 1 });
});

test("rejects incomplete, repeated, unknown and invalid responses instead of scoring them as skips", () => {
  const snapshot = createStandaloneTestSnapshot([candidate("q")], 1);
  for (const responses of [
    [],
    [
      { questionId: "q", optionId: "a" },
      { questionId: "q", optionId: "b" },
    ],
    [{ questionId: "unknown", optionId: "a" }],
    [{ questionId: "q", optionId: "missing" }],
    [{ questionId: "q" }],
  ]) {
    assert.throws(() => scoreStandaloneAttempt(snapshot, responses));
  }
});

test("rejects invalid snapshots, scoring rules and unsupported versions", () => {
  for (const overrides of [
    { versionId: "" },
    { optionIds: ["a", "a"] },
    { correctOptionId: "missing" },
    { correctUnits: 0 },
    { correctUnits: 0.5 },
    { incorrectPenaltyUnits: -1 },
  ]) {
    assert.throws(() =>
      createStandaloneTestSnapshot([candidate("q", overrides)], 1),
    );
  }
  const snapshot = createStandaloneTestSnapshot([candidate("q")], 1);
  assert.throws(
    () => createStandaloneTestSnapshot([candidate("q")], 0),
    /Units per mark/,
  );
  assert.throws(
    () => scoreStandaloneAttempt({ ...snapshot, unitsPerMark: 0 }, []),
    /Units per mark/,
  );
  assert.throws(
    () => scoreStandaloneAttempt({ ...snapshot, scoringVersion: "future" }, []),
    /Unsupported/,
  );
  assert.throws(
    () =>
      scoreStandaloneAttempt(
        {
          ...snapshot,
          questions: [{ ...snapshot.questions[0], verification: "pending" }],
        },
        [],
      ),
    /Invalid verification/,
  );
  assert.throws(
    () =>
      scoreStandaloneAttempt(
        {
          ...snapshot,
          questions: [snapshot.questions[0], snapshot.questions[0]],
        },
        [],
      ),
    /Duplicate question/,
  );
});

test("supports negative scores and rejects unsafe total precision", () => {
  const negative = createStandaloneTestSnapshot(
    [candidate("q", { incorrectPenaltyUnits: 7 })],
    1,
  );
  assert.equal(
    scoreStandaloneAttempt(negative, [{ questionId: "q", optionId: "b" }])
      .scoreUnits,
    -7,
  );
  const large = createStandaloneTestSnapshot(
    [
      candidate("q1", { correctUnits: Number.MAX_SAFE_INTEGER }),
      candidate("q2"),
    ],
    1,
  );
  assert.throws(
    () =>
      scoreStandaloneAttempt(large, [
        { questionId: "q1", optionId: "a" },
        { questionId: "q2", optionId: "a" },
      ]),
    /precision/,
  );
});
