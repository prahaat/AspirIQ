import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  AuthenticationFailedError,
  PasswordAuthentication,
} from "../dist/features/identity/password-authentication.js";
import { hashPassword } from "../dist/features/identity/password.js";

const hash = await hashPassword("student password");
const account = {
  user_id: "student",
  identity_id: "identity",
  password_hash: hash,
};
const expiresAt = new Date("2030-01-01T00:00:00Z");

function fakePool(accountRows, transactionResults) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
      const result = transactionResults.shift();
      if (result instanceof Error) throw result;
      return result;
    },
    release() {},
  };
  return {
    calls,
    pool: {
      async query(sql, params) {
        calls.push({ sql, params });
        return { rows: accountRows };
      },
      async connect() {
        return client;
      },
    },
  };
}

test("session creation locks the verified account and stores only a token hash", async () => {
  const fake = fakePool(
    [account],
    [{ rowCount: 1 }, { rows: [{ id: "session", expires_at: expiresAt }] }],
  );
  const result = await new PasswordAuthentication(fake.pool).createSession(
    " student@example.test ",
    "student password",
    3600,
  );
  assert.equal(result.sessionId, "session");
  assert.equal(result.userId, "student");
  assert.equal(result.expiresAt, expiresAt);
  assert.equal(Buffer.from(result.refreshToken, "base64url").length, 32);
  assert.match(fake.calls[2].sql, /FOR SHARE OF u, i, pc/);
  assert.deepEqual(fake.calls[2].params, [
    "student",
    "identity",
    "student@example.test",
    hash,
  ]);
  assert.equal(
    fake.calls[3].params[1],
    createHash("sha256").update(result.refreshToken, "ascii").digest("hex"),
  );
  assert.notEqual(fake.calls[3].params[1], result.refreshToken);
  assert.equal(fake.calls[3].params[3], 3600);
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("a stale credential cannot create a session", async () => {
  const fake = fakePool([account], [{ rowCount: 0 }]);
  await assert.rejects(
    new PasswordAuthentication(fake.pool).createSession(
      "student@example.test",
      "student password",
      3600,
    ),
    AuthenticationFailedError,
  );
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  assert.equal(fake.calls.length, 4);
});

test("session insertion failure rolls back instead of returning a token", async () => {
  for (const failure of [new Error("insert failed"), { rows: [] }]) {
    const fake = fakePool([account], [{ rowCount: 1 }, failure]);
    await assert.rejects(
      new PasswordAuthentication(fake.pool).createSession(
        "student@example.test",
        "student password",
        3600,
      ),
      /insert failed|no row/,
    );
    assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  }
});

test("invalid lifetime and credentials cannot create sessions", async () => {
  const fake = fakePool([], []);
  const auth = new PasswordAuthentication(fake.pool);
  for (const lifetime of [0, -1, 2_592_001, 1.5, NaN]) {
    await assert.rejects(
      auth.createSession("student@example.test", "wrong", lifetime),
      TypeError,
    );
  }
  assert.equal(fake.calls.length, 0);
  await assert.rejects(
    auth.createSession("student@example.test", "wrong", 3600),
    AuthenticationFailedError,
  );
  assert.equal(fake.calls.length, 1);
});

test("session creation can also issue a hashed, shorter-lived access token", async () => {
  const accessExpires = new Date("2029-12-31T23:15:00Z");
  const fake = fakePool(
    [account],
    [
      { rowCount: 1 },
      {
        rows: [
          {
            id: "session",
            expires_at: expiresAt,
            access_expires_at: accessExpires,
          },
        ],
      },
    ],
  );
  const result = await new PasswordAuthentication(fake.pool).createSession(
    "student@example.test",
    "student password",
    3600,
    900,
  );
  assert.equal(Buffer.from(result.accessToken, "base64url").length, 32);
  assert.equal(result.accessExpiresAt, accessExpires);
  const insert = fake.calls[3];
  assert.match(insert.sql, /access_hash, access_expires_at/);
  assert.equal(
    insert.params[4],
    createHash("sha256").update(result.accessToken, "ascii").digest("hex"),
  );
  assert.equal(insert.params[5], 900);
  assert.notEqual(result.accessToken, result.refreshToken);
});

test("access lifetime must be bounded and within the session", async () => {
  const auth = new PasswordAuthentication(fakePool([account], []).pool);
  for (const access of [0, 3601, 1.5, 7200]) {
    await assert.rejects(
      auth.createSession(
        "student@example.test",
        "student password",
        3600,
        access,
      ),
      TypeError,
    );
  }
});
