import assert from "node:assert/strict";
import test from "node:test";
import { selectPracticeQuestions } from "./eligibility.ts";

const candidates = [
  { id: "approved", reviewStatus: "approved", rights: "permitted" },
  { id: "pending", reviewStatus: "pending", rights: "permitted" },
  { id: "rejected", reviewStatus: "rejected", rights: "permitted" },
  { id: "unknown-rights", reviewStatus: "approved", rights: "unknown" },
  { id: "prohibited", reviewStatus: "pending", rights: "prohibited" },
];

test("review is required by default, and missing rights never qualify", () => {
  assert.deepEqual(selectPracticeQuestions(candidates), {
    questions: [{ id: "approved", verification: "approved" }],
    containsUnverified: false,
  });
});

test("opt-in includes pending questions, labels them, and does not approve them", () => {
  const selection = selectPracticeQuestions(candidates, true);
  assert.deepEqual(selection, {
    questions: [
      { id: "approved", verification: "approved" },
      { id: "pending", verification: "unverified" },
    ],
    containsUnverified: true,
  });
  assert.equal(candidates[1].reviewStatus, "pending");
  assert.equal(
    selectPracticeQuestions(candidates, false).containsUnverified,
    false,
  );
  assert.equal(selection.containsUnverified, true);
});

test("rejects malformed or duplicate identities and invalid policy inputs", () => {
  assert.throws(
    () => selectPracticeQuestions([candidates[0], candidates[0]]),
    /Duplicate/,
  );
  assert.throws(
    () => selectPracticeQuestions([{ ...candidates[0], id: "" }]),
    /nonempty/,
  );
  assert.throws(
    () =>
      selectPracticeQuestions([{ ...candidates[0], reviewStatus: "unknown" }]),
    /review status/,
  );
  assert.throws(
    () =>
      selectPracticeQuestions([{ ...candidates[0], rights: "unknown-value" }]),
    /rights/,
  );
  assert.throws(() => selectPracticeQuestions(candidates, "yes"), /boolean/);
});
