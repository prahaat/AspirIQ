import assert from "node:assert/strict";
import { test } from "node:test";
import {
  removeSampleNote,
  SAMPLE_NOTE_MAX_LENGTH,
  updateSampleNote,
} from "./preview-notes.ts";

test("notes can be edited and removed independently without mutating earlier state", () => {
  const initial = new Map();
  const first = updateSampleNote(initial, "q1", "First");
  const second = updateSampleNote(first, "q2", "Second");
  const edited = updateSampleNote(second, "q1", "");
  const removed = removeSampleNote(edited, "q1");

  assert.equal(initial.size, 0);
  assert.equal(first.get("q1"), "First");
  assert.equal(second.get("q1"), "First");
  assert.equal(edited.get("q1"), "");
  assert.equal(removed.has("q1"), false);
  assert.equal(removed.get("q2"), "Second");
});

test("notes reject blank IDs and text exceeding the input limit", () => {
  assert.throws(() => updateSampleNote(new Map(), " ", "note"), /Invalid sample note/);
  assert.throws(
    () => updateSampleNote(new Map(), "q1", "x".repeat(SAMPLE_NOTE_MAX_LENGTH + 1)),
    /Invalid sample note/,
  );
  assert.throws(() => removeSampleNote(new Map(), ""), /Invalid sample note/);
});
