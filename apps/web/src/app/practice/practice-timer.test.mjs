import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatPracticeTime,
  getRemainingSeconds,
} from "./practice-timer.ts";

test("remaining time rounds up and never becomes negative", () => {
  assert.equal(getRemainingSeconds(10_000, 1_001), 9);
  assert.equal(getRemainingSeconds(10_000, 10_000), 0);
  assert.equal(getRemainingSeconds(10_000, 11_000), 0);
});

test("practice time is formatted as minutes and zero-padded seconds", () => {
  assert.equal(formatPracticeTime(300), "5:00");
  assert.equal(formatPracticeTime(9), "0:09");
  assert.equal(formatPracticeTime(0), "0:00");
});

test("invalid timer values are rejected", () => {
  assert.throws(
    () => getRemainingSeconds(Number.NaN, 0),
    /timestamps must be finite/,
  );
  assert.throws(
    () => formatPracticeTime(-1),
    /non-negative integer/,
  );
});
