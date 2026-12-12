import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AuthenticationFailedError,
  PasswordAuthentication,
} from "../dist/features/identity/password-authentication.js";
import {
  hashPassword,
  verifyPasswordWithDummy,
} from "../dist/features/identity/password.js";

const password = "student password";
const hash = await hashPassword(password);
const account = {
  user_id: "student",
  identity_id: "identity",
  password_hash: hash,
};

function fakePool(results) {
  const calls = [];
  return {
    calls,
    pool: {
      async query(sql, params) {
        calls.push({ sql, params });
        const result = results.shift();
        if (result instanceof Error) throw result;
        return result;
      },
    },
  };
}

test("valid credentials return the verified active user after rechecking state", async () => {
  const fake = fakePool([{ rows: [account] }, { rowCount: 1 }]);
  const auth = new PasswordAuthentication(fake.pool);
  assert.equal(
    await auth.authenticate(" Student@Example.test ", password),
    "student",
  );
  assert.deepEqual(fake.calls[0].params, ["Student@Example.test"]);
  assert.deepEqual(fake.calls[1].params, [
    "student",
    "identity",
    "Student@Example.test",
    hash,
  ]);
});

test("missing, malformed and incorrect credentials all fail", async () => {
  for (const rows of [
    [],
    [{ ...account, password_hash: "invalid" }],
    [account],
  ]) {
    const fake = fakePool([{ rows }]);
    await assert.rejects(
      new PasswordAuthentication(fake.pool).authenticate(
        "student@example.test",
        "wrong",
      ),
      AuthenticationFailedError,
    );
    assert.equal(fake.calls.length, 1);
  }
  assert.equal(
    await verifyPasswordWithDummy("aspiriq internal dummy credential", null),
    false,
  );
});

test("a credential or account changed during password verification cannot authenticate", async () => {
  const fake = fakePool([{ rows: [account] }, { rowCount: 0 }]);
  await assert.rejects(
    new PasswordAuthentication(fake.pool).authenticate(
      "student@example.test",
      password,
    ),
    AuthenticationFailedError,
  );
});

test("invalid inputs and database failures are surfaced", async () => {
  const fake = fakePool([new Error("database unavailable")]);
  const auth = new PasswordAuthentication(fake.pool);
  await assert.rejects(auth.authenticate("not an email", password), TypeError);
  await assert.rejects(
    auth.authenticate("student@example.test", "x".repeat(1025)),
    AuthenticationFailedError,
  );
  assert.equal(fake.calls.length, 0);
  await assert.rejects(
    auth.authenticate("student@example.test", password),
    /database unavailable/,
  );
});
