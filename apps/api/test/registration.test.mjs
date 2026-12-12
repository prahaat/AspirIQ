import assert from "node:assert/strict";
import { test } from "node:test";
import { Registration } from "../dist/features/identity/registration.js";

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

test("pending registration stores no user-selected password or display name", async () => {
  const fake = fakePool([
    { rows: [{ id: "user" }] },
    { rows: [{ id: "identity" }] },
    { rows: [{ email: "student@example.test" }] },
    {},
  ]);
  const input = { email: " student@example.test " };
  const pending = new Registration(fake.pool).createPending(input, 300);
  input.email = "changed@example.test";
  const result = await pending;
  assert.equal(result.email, "student@example.test");
  assert.equal(fake.calls[2].params[1], "student@example.test");
  assert.equal(
    fake.calls.some((call) => call.sql.includes("password_credential")),
    false,
  );
  assert.equal(fake.calls[4].params.includes(result.token), false);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("invalid inputs and pre-verification profile fields are rejected", async () => {
  const registration = new Registration({
    connect: () => {
      throw new Error("unexpected connection");
    },
  });
  for (const invalid of [
    { email: "not-an-address" },
    { email: "a@@b" },
    { email: "a\u0000@b" },
    { email: `${"a".repeat(252)}@b.test` },
    { email: "a@b", password: "unsafe" },
    { email: "a@b", displayName: "unsafe" },
  ]) {
    await assert.rejects(registration.createPending(invalid, 300), TypeError);
  }
  await assert.rejects(
    registration.createPending({ email: "a@b" }, 0),
    TypeError,
  );
});

test("failure to create a challenge rolls back the pending account", async () => {
  const fake = fakePool([
    { rows: [{ id: "user" }] },
    { rows: [{ id: "identity" }] },
    { rows: [{ email: "student@example.test" }] },
    new Error("challenge storage failed"),
  ]);
  await assert.rejects(
    new Registration(fake.pool).createPending(
      { email: "student@example.test" },
      300,
    ),
    /challenge storage failed/,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});
