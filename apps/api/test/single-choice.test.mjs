import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSingleChoiceQuestion } from "../dist/features/question-bank/single-choice.js";

const content = {
  stem: "Which option is correct?",
  options: [
    { id: "a", text: "First" },
    { id: "b", text: "Second" },
  ],
};
const answerKey = { correctOptionId: "a" };

test("valid single-choice content and a separate answer key are accepted", () => {
  assert.doesNotThrow(() => validateSingleChoiceQuestion(content, answerKey));
});

test("single-choice questions require a stem and at least two valid options", () => {
  for (const invalid of [
    null,
    [],
    { ...content, stem: " " },
    { ...content, options: null },
    { ...content, options: [content.options[0]] },
    { ...content, options: [null, content.options[1]] },
    { ...content, options: [{ id: " a", text: "First" }, content.options[1]] },
    { ...content, options: [{ id: "a", text: " " }, content.options[1]] },
    { ...content, options: [content.options[0], content.options[0]] },
  ]) {
    assert.throws(
      () => validateSingleChoiceQuestion(invalid, answerKey),
      TypeError,
    );
  }
});

test("answer key must identify exactly one existing option", () => {
  for (const invalid of [
    null,
    [],
    {},
    { correctOptionId: "missing" },
    { correctOptionId: " a" },
    { correctOptionId: ["a", "b"] },
  ]) {
    assert.throws(
      () => validateSingleChoiceQuestion(content, invalid),
      TypeError,
    );
  }
});
