import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RefreshRejectedError,
  Sessions,
} from "../dist/features/identity/sessions.js";

function fakePool(results) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
      return results.shift();
    },
    release() {},
  };
  return {
    calls,
    pool: {
      connect: async () => client,
      query: async (sql, params) => {
        calls.push({ sql, params });
        return results.shift();
      },
    },
  };
}

test("malformed refresh tokens are rejected without touching the database", async () => {
  const fake = fakePool([]);
  await assert.rejects(
    new Sessions(fake.pool).refresh("short", 900),
    RefreshRejectedError,
  );
  assert.equal(fake.calls.length, 0);
});

test("unknown refresh tokens are rejected and the transaction commits", async () => {
  const fake = fakePool([{ rows: [] }]);
  await assert.rejects(
    new Sessions(fake.pool).refresh("A".repeat(43), 900),
    (error) => error instanceof RefreshRejectedError && !error.reuseDetected,
  );
  assert.equal(fake.calls.at(-1).sql, "COMMIT");
});

test("a revoked refresh token revokes its family and reports reuse", async () => {
  const fake = fakePool([
    {
      rows: [
        {
          id: "s",
          user_id: "u",
          family_id: "f",
          expires_at: new Date(),
          revoked: true,
          expired: false,
          user_active: true,
        },
      ],
    },
    { rowCount: 2 },
  ]);
  await assert.rejects(
    new Sessions(fake.pool).refresh("A".repeat(43), 900),
    (error) => error.reuseDetected === true,
  );
  const revokeFamily = fake.calls.find((call) =>
    /family_id = \$1/.test(call.sql),
  );
  assert.deepEqual(revokeFamily.params, ["f", "u"]);
  assert.equal(
    fake.calls.at(-1).sql,
    "COMMIT",
    "the family revocation is kept",
  );
});

test("rotation revokes the old row and keeps the family's absolute expiry", async () => {
  const expires = new Date("2030-01-01T00:00:00Z");
  const accessExpires = new Date("2029-12-31T23:15:00Z");
  const fake = fakePool([
    {
      rows: [
        {
          id: "old",
          user_id: "u",
          family_id: "f",
          expires_at: expires,
          revoked: false,
          expired: false,
          user_active: true,
        },
      ],
    },
    { rowCount: 1 },
    { rows: [{ id: "new", access_expires_at: accessExpires }] },
  ]);
  const rotated = await new Sessions(fake.pool).refresh("A".repeat(43), 900);
  assert.equal(rotated.sessionId, "new");
  assert.equal(rotated.familyId, "f");
  assert.equal(rotated.expiresAt, expires);
  assert.notEqual(rotated.refreshToken, "A".repeat(43));
  const insert = fake.calls.find((call) =>
    /INSERT INTO auth_session/.test(call.sql),
  );
  assert.equal(insert.params[2], "f");
  assert.equal(insert.params[3], expires);
  assert.match(insert.sql, /LEAST\(/);
});

test("expired sessions and inactive users cannot refresh", async () => {
  for (const flags of [
    { expired: true, user_active: true },
    { expired: false, user_active: false },
  ]) {
    const fake = fakePool([
      {
        rows: [
          {
            id: "s",
            user_id: "u",
            family_id: "f",
            expires_at: new Date(),
            revoked: false,
            ...flags,
          },
        ],
      },
    ]);
    await assert.rejects(
      new Sessions(fake.pool).refresh("A".repeat(43), 900),
      (error) => error instanceof RefreshRejectedError && !error.reuseDetected,
    );
  }
});

test("revoke ignores malformed IDs and scopes by user", async () => {
  const fake = fakePool([{ rowCount: 1 }, { rowCount: 0 }]);
  const sessions = new Sessions(fake.pool);
  assert.equal(await sessions.revoke("u", "not-a-uuid"), false);
  const id = "11111111-2222-3333-4444-555555555555";
  assert.equal(await sessions.revoke("u", id), true);
  assert.deepEqual(fake.calls[0].params, ["u", id]);
  assert.equal(await sessions.revoke("other", id), false);
});

test("list marks the current session", async () => {
  const fake = fakePool([
    {
      rows: [
        {
          family_id: "a",
          started_at: new Date(2),
          last_used_at: null,
          expires_at: new Date(3),
        },
        {
          family_id: "b",
          started_at: new Date(1),
          last_used_at: new Date(2),
          expires_at: new Date(3),
        },
      ],
    },
  ]);
  const list = await new Sessions(fake.pool).list("u", "b");
  assert.deepEqual(
    list.map((s) => [s.id, s.current]),
    [
      ["a", false],
      ["b", true],
    ],
  );
});
