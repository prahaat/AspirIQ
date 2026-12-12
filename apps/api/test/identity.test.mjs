import assert from "node:assert/strict";
import { test } from "node:test";
import { assertProductionAuthDisabled } from "../dist/features/identity/auth-config.js";
import {
  hashPassword,
  verifyPassword,
} from "../dist/features/identity/password.js";
import { createApp } from "../dist/main.js";

test("password hashes are salted and verify without exposing plaintext", async () => {
  const first = await hashPassword("test-password-123");
  const second = await hashPassword("test-password-123");
  assert.notEqual(first, second);
  assert.equal(await verifyPassword("test-password-123", first), true);
  assert.equal(await verifyPassword("incorrect-password", first), false);
  assert.equal(first.includes("test-password-123"), false);
});

test("password verifier rejects malformed encodings and invalid input", async () => {
  assert.equal(await verifyPassword("secret", "not-a-hash"), false);
  assert.equal(await verifyPassword("secret", ""), false);
  assert.equal(await verifyPassword("x".repeat(1_025), "not-a-hash"), false);
  await assert.rejects(hashPassword(""), /Password must contain/);
  await assert.rejects(
    hashPassword("x".repeat(1_025)),
    /Password must contain/,
  );
});

test("production authentication stays disabled pending explicit approval", () => {
  assert.doesNotThrow(() =>
    assertProductionAuthDisabled({
      NODE_ENV: "production",
      AUTH_ENABLED: "false",
    }),
  );
  assert.throws(
    () =>
      assertProductionAuthDisabled({
        NODE_ENV: "production",
        AUTH_ENABLED: "true",
      }),
    /provider, jurisdiction, and security policy are approved/,
  );
  assert.doesNotThrow(() =>
    assertProductionAuthDisabled({
      NODE_ENV: "development",
      AUTH_ENABLED: "true",
    }),
  );
});

test("API bootstrap rejects production auth before creating the app", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousAuthEnabled = process.env.AUTH_ENABLED;
  process.env.NODE_ENV = "production";
  process.env.AUTH_ENABLED = "true";
  try {
    await assert.rejects(
      createApp(),
      /provider, jurisdiction, and security policy are approved/,
    );
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousAuthEnabled === undefined) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = previousAuthEnabled;
  }
});
