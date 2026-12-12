import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  EmailVerification,
  VerificationUnavailableError,
} from "../dist/features/identity/email-verification.js";
import { verifyPassword } from "../dist/features/identity/password.js";

function fakePool(results) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
      const result = results.shift();
      if (result instanceof Error) throw result;
      return result;
    },
    release() {},
  };
  return {
    pool: {
      connect: async () => client,
      query: async (sql, params) => {
        calls.push({ sql, params });
        return { rowCount: 1 };
      },
    },
    calls,
  };
}

const challenge = {
  id: "challenge",
  identity_id: "identity",
  user_id: "user",
  email_snapshot: "student@example.test",
};
const token = randomBytes(32).toString("base64url");
const details = { displayName: "Student", password: "student password" };
const success = () => [
  { rows: [challenge] },
  { rowCount: 1 },
  { rowCount: 1 },
  { rowCount: 1 },
  { rows: [{ id: "student-role" }] },
  { rows: [] },
  { rowCount: 1 },
  { rowCount: 1 },
];

test("issue returns a random token while storing only its hash", async () => {
  const fake = fakePool([{ rows: [{ email: challenge.email_snapshot }] }, {}]);
  const result = await new EmailVerification(fake.pool).issue(
    "user",
    "identity",
    300,
  );
  assert.equal(result.email, challenge.email_snapshot);
  assert.equal(Buffer.from(result.token, "base64url").length, 32);
  assert.deepEqual(
    fake.calls[2].params[2],
    createHash("sha256").update(result.token, "ascii").digest(),
  );
  assert.equal(fake.calls[2].params.includes(result.token), false);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("invalid lifetime and token are rejected before database access", async () => {
  const verification = new EmailVerification({
    connect: () => {
      throw new Error("unexpected connection");
    },
  });
  for (const lifetime of [0, -1, 86_401, 1.5, NaN]) {
    await assert.rejects(
      verification.issue("user", "identity", lifetime),
      TypeError,
    );
  }
  for (const invalid of ["", "x", "a".repeat(42) + "b", null]) {
    await assert.rejects(
      verification.verify(invalid, details),
      VerificationUnavailableError,
    );
  }
});

test("unavailable identity cannot receive a verification challenge", async () => {
  const fake = fakePool([{ rows: [] }]);
  await assert.rejects(
    new EmailVerification(fake.pool).issue("user", "identity", 300),
    VerificationUnavailableError,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});

test("verify activates the user and assigns only the student role atomically", async () => {
  const fake = fakePool(success());
  await new EmailVerification(fake.pool).verify(token, details);
  assert.deepEqual(fake.calls[5].params, ["user", "Student"]);
  assert.equal(
    await verifyPassword(details.password, fake.calls[8].params[1]),
    true,
  );
  assert.notEqual(fake.calls[8].params[1], details.password);
  assert.deepEqual(fake.calls[9].params, ["user", "student-role"]);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("invalid setup details cannot consume a challenge", async () => {
  const fake = fakePool([]);
  await assert.rejects(
    new EmailVerification(fake.pool).verify(token, {
      displayName: " ",
      password: "student password",
    }),
    TypeError,
  );
  assert.equal(fake.calls.length, 0);
  await assert.rejects(
    new EmailVerification(fake.pool).verify(token, {
      displayName: "Student",
      password: "",
    }),
    TypeError,
  );
  assert.equal(fake.calls.length, 1);
});

test("unknown tokens are rejected before password hashing or transaction", async () => {
  const verification = new EmailVerification({
    query: async () => ({ rowCount: 0 }),
    connect: () => {
      throw new Error("unexpected connection");
    },
  });
  await assert.rejects(
    verification.verify(token, { displayName: "Student", password: "" }),
    VerificationUnavailableError,
  );
});

test("unknown, expired, changed, and inactive verification attempts roll back", async () => {
  for (const results of [
    [{ rows: [] }],
    [{ rows: [challenge] }, { rowCount: 0 }],
    [{ rows: [challenge] }, { rowCount: 1 }, { rowCount: 0 }],
    [{ rows: [challenge] }, { rowCount: 1 }, { rowCount: 1 }, { rowCount: 0 }],
  ]) {
    const fake = fakePool(results);
    await assert.rejects(
      new EmailVerification(fake.pool).verify(token, details),
      VerificationUnavailableError,
    );
    assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  }
});

test("missing default role or unexpected existing roles prevent activation", async () => {
  for (const [results, message] of [
    [
      [
        { rows: [challenge] },
        { rowCount: 1 },
        { rowCount: 1 },
        { rowCount: 1 },
        { rows: [] },
      ],
      /not provisioned/,
    ],
    [
      [
        { rows: [challenge] },
        { rowCount: 1 },
        { rowCount: 1 },
        { rowCount: 1 },
        { rows: [{ id: "student-role" }] },
        { rows: [{ role_id: "admin", scope_type: "global", scope_id: null }] },
      ],
      /unapproved role/,
    ],
  ]) {
    const fake = fakePool(results);
    await assert.rejects(
      new EmailVerification(fake.pool).verify(token, details),
      message,
    );
    assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  }
});

test("pending email owner can request a new challenge", async () => {
  const fake = fakePool([
    { rows: [{ id: "identity", user_id: "user" }] },
    { rows: [{ email: challenge.email_snapshot }] },
    {},
  ]);
  const issued = await new EmailVerification(fake.pool).reissue(
    " student@example.test ",
    300,
  );
  assert.equal(issued.email, challenge.email_snapshot);
  assert.equal(fake.calls[1].params[0], challenge.email_snapshot);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("unknown or non-pending identities cannot be reissued", async () => {
  const fake = fakePool([{ rows: [] }]);
  await assert.rejects(
    new EmailVerification(fake.pool).reissue("student@example.test", 300),
    VerificationUnavailableError,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});
