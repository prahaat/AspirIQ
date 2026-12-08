import assert from "node:assert/strict";
import { test } from "node:test";
import { Registration } from "../dist/identity/registration.js";
import { verifyPassword } from "../dist/identity/password.js";

function fakePool(results) {
  const calls = [];
  return {
    calls,
    pool: {
      connect: async () => ({
        async query(sql, params) {
          calls.push({ sql, params });
          if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
          const result = results.shift();
          if (result instanceof Error) throw result;
          return result;
        },
        release() {},
      }),
    },
  };
}

const input = {
  email: " student@example.test ",
  displayName: " Student ",
  password: "example password",
};

test("pending registration stores a password hash and verification challenge atomically", async () => {
  const fake = fakePool([
    { rows: [{ id: "user" }] },
    { rows: [{ id: "identity" }] },
    {},
    { rows: [{ email: "student@example.test" }] },
    {},
  ]);
  const result = await new Registration(fake.pool).createPending(input, 300);
  assert.equal(result.userId, "user");
  assert.equal(result.email, "student@example.test");
  assert.equal(fake.calls[1].params[0], "Student");
  assert.equal(fake.calls[2].params[1], "student@example.test");
  assert.equal(
    await verifyPassword(input.password, fake.calls[3].params[1]),
    true,
  );
  assert.notEqual(fake.calls[3].params[1], input.password);
  assert.equal(fake.calls[5].params.includes(result.token), false);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("invalid inputs do not open a database transaction", async () => {
  const registration = new Registration({
    connect: () => {
      throw new Error("unexpected connection");
    },
  });
  for (const invalid of [
    { ...input, email: "not-an-address" },
    { ...input, email: "a@@b" },
    { ...input, email: "a\u0000@b" },
    { ...input, email: `${"a".repeat(252)}@b.test` },
    { ...input, displayName: " " },
    { ...input, displayName: "A\u0000B" },
    { ...input, displayName: "x".repeat(257) },
    { ...input, password: "" },
  ]) {
    await assert.rejects(registration.createPending(invalid, 300), TypeError);
  }
  await assert.rejects(registration.createPending(input, 0), TypeError);
});

test("registration captures input before asynchronous password hashing", async () => {
  const fake = fakePool([
    { rows: [{ id: "user" }] },
    { rows: [{ id: "identity" }] },
    {},
    { rows: [{ email: "student@example.test" }] },
    {},
  ]);
  const values = { ...input };
  const pending = new Registration(fake.pool).createPending(values, 300);
  values.email = "other@example.test";
  values.displayName = "Changed";
  values.password = "changed password";
  await pending;
  assert.equal(fake.calls[1].params[0], "Student");
  assert.equal(fake.calls[2].params[1], "student@example.test");
  assert.equal(
    await verifyPassword(input.password, fake.calls[3].params[1]),
    true,
  );
});

test("failure to create a challenge rolls back the pending account", async () => {
  const fake = fakePool([
    { rows: [{ id: "user" }] },
    { rows: [{ id: "identity" }] },
    {},
    { rows: [{ email: "student@example.test" }] },
    new Error("challenge storage failed"),
  ]);
  await assert.rejects(
    new Registration(fake.pool).createPending(input, 300),
    /challenge storage failed/,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});
