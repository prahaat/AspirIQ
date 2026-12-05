import assert from "node:assert/strict";
import test from "node:test";
import { commitReviewedImport, OriginalDeletionError } from "./commit.ts";

function review() {
  return {
    questions: [
      {
        question: "What is 2 + 3?",
        options: [
          { id: "a", text: "4" },
          { id: "b", text: "5" },
        ],
        answer: "b",
        explanation: "Two plus three is five.",
        unusedDocumentText: "must not be saved",
      },
    ],
    rightsConfirmed: true,
    reviewConfirmed: true,
    attributionRequired: true,
    attribution: "Synthetic example",
  };
}

test("saves only question fields and required attribution before deleting the original", async () => {
  const calls = [];
  const store = {
    async saveAtomically(questions, attribution) {
      calls.push("save");
      assert.deepEqual(questions, [
        {
          question: "What is 2 + 3?",
          options: [
            { id: "a", text: "4" },
            { id: "b", text: "5" },
          ],
          answer: "b",
          explanation: "Two plus three is five.",
        },
      ]);
      assert.equal(attribution, "Synthetic example");
    },
  };
  const result = await commitReviewedImport(review(), store, async () => {
    calls.push("delete");
    return "deleted";
  });
  assert.equal(result, "deleted");
  assert.deepEqual(calls, ["save", "delete"]);
});

test("rejects unconfirmed rights, unreviewed content, invalid questions and missing attribution without side effects", async () => {
  const invalid = [
    { ...review(), rightsConfirmed: false },
    { ...review(), reviewConfirmed: false },
    { ...review(), attribution: "" },
    { ...review(), questions: [] },
    {
      ...review(),
      questions: [{ ...review().questions[0], answer: "missing" }],
    },
    {
      ...review(),
      questions: [
        {
          ...review().questions[0],
          options: [
            { id: "a", text: "A" },
            { id: "a", text: "B" },
          ],
        },
      ],
    },
  ];
  for (const input of invalid) {
    let touched = false;
    await assert.rejects(
      commitReviewedImport(
        input,
        {
          async saveAtomically() {
            touched = true;
          },
        },
        async () => {
          touched = true;
          return "deleted";
        },
      ),
    );
    assert.equal(touched, false);
  }
});

test("does not delete the original when saving fails", async () => {
  const failure = new Error("disk full");
  let deleted = false;
  await assert.rejects(
    commitReviewedImport(
      review(),
      {
        async saveAtomically() {
          throw failure;
        },
      },
      async () => {
        deleted = true;
        return "deleted";
      },
    ),
    failure,
  );
  assert.equal(deleted, false);
});

test("waits for the durable commit before attempting deletion", async () => {
  let finishCommit;
  const commit = new Promise((resolve) => {
    finishCommit = resolve;
  });
  let deleted = false;
  const result = commitReviewedImport(
    review(),
    {
      async saveAtomically() {
        await commit;
      },
    },
    async () => {
      deleted = true;
      return "deleted";
    },
  );
  assert.equal(deleted, false);
  finishCommit();
  assert.equal(await result, "deleted");
  assert.equal(deleted, true);
});

test("reports a completed save separately when original deletion fails", async () => {
  const failure = new Error("provider denied deletion");
  let saved = false;
  await assert.rejects(
    commitReviewedImport(
      review(),
      {
        async saveAtomically() {
          saved = true;
        },
      },
      async () => {
        throw failure;
      },
    ),
    (error) =>
      error instanceof OriginalDeletionError && error.cause === failure,
  );
  assert.equal(saved, true);
});

test("requests manual deletion when the original cannot be removed", async () => {
  const result = await commitReviewedImport(
    review(),
    { async saveAtomically() {} },
    async () => "unavailable",
  );
  assert.equal(result, "manual-deletion-required");
});
