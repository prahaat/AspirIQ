import assert from "node:assert/strict";
import test from "node:test";
import { createStorageOpener } from "./bootstrap.ts";

const key = "a".repeat(64);

function fixture(initial = {}) {
  const state = {
    key: null,
    database: false,
    sidecars: false,
    cipher: true,
    version: 1,
    ...initial,
  };
  const calls = [];
  const db = {
    async getFirstAsync(sql) {
      calls.push(sql);
      if (sql === "PRAGMA cipher_version") {
        return state.cipher ? { cipher_version: "4" } : null;
      }
      if (state.readError) throw state.readError;
      return state.version === null ? null : { format_version: state.version };
    },
    async execAsync(sql) {
      calls.push(sql);
      if (state.execError) throw state.execError;
    },
    async closeAsync() {
      calls.push("close");
    },
  };
  const dependencies = {
    async readKey() {
      return state.key;
    },
    async writeKey(value) {
      calls.push("writeKey");
      if (state.writeError) throw state.writeError;
      state.key = value;
    },
    async generateKey() {
      calls.push("generateKey");
      return key;
    },
    async databaseFilesExist() {
      return { database: state.database, sidecars: state.sidecars };
    },
    async openDatabase() {
      calls.push("open");
      state.database = true;
      return db;
    },
  };
  return { state, calls, db, open: createStorageOpener(dependencies) };
}

test("initializes once and shares concurrent opens", async () => {
  const { state, calls, db, open } = fixture();
  const [first, second] = await Promise.all([open(), open()]);
  assert.equal(first, db);
  assert.equal(second, db);
  assert.equal(state.key, key);
  assert.equal(calls.filter((call) => call === "open").length, 1);
  assert.deepEqual(calls.slice(0, 4), [
    "generateKey",
    "writeKey",
    "open",
    "PRAGMA cipher_version",
  ]);
  assert.equal(calls[4], `PRAGMA key = '${key}'`);
  assert.match(calls[5], /CREATE TABLE storage_metadata/);
});

test("reopens existing data without generating a key or replacing metadata", async () => {
  const { calls, open } = fixture({ key, database: true });
  await open();
  assert.deepEqual(calls, [
    "open",
    "PRAGMA cipher_version",
    `PRAGMA key = '${key}'`,
    "SELECT format_version FROM storage_metadata WHERE id = 1",
  ]);
});

test("never opens or creates a key when database or key is missing", async () => {
  for (const initial of [
    { database: true },
    { sidecars: true },
    { key },
    { key, sidecars: true },
  ]) {
    const { calls, open } = fixture(initial);
    await assert.rejects(open(), /missing/);
    assert.deepEqual(calls, []);
  }
});

test("rejects malformed stored keys and failed key writes before opening", async () => {
  const invalid = fixture({ key: "not-a-key", database: true });
  await assert.rejects(invalid.open(), /Invalid local database encryption key/);
  assert.deepEqual(invalid.calls, []);

  const failure = new Error("secure storage unavailable");
  const unwritable = fixture({ writeError: failure });
  await assert.rejects(unwritable.open(), failure);
  assert.deepEqual(unwritable.calls, ["generateKey", "writeKey"]);
});

test("fails closed when SQLCipher is unavailable", async () => {
  const { calls, open } = fixture({ key, database: true, cipher: false });
  await assert.rejects(open(), /SQLCipher is unavailable/);
  assert.deepEqual(calls, ["open", "PRAGMA cipher_version", "close"]);
});

test("preserves existing data when the key is wrong, data is corrupt, or metadata is incomplete", async () => {
  const failure = new Error("file is not a database");
  for (const initial of [
    { readError: failure },
    { version: null },
    { version: 2 },
  ]) {
    const { calls, open } = fixture({ key, database: true, ...initial });
    await assert.rejects(
      open(),
      initial.readError ?? /Unsupported or incomplete/,
    );
    assert.equal(calls.at(-1), "close");
    assert.equal(
      calls.some((call) => call.includes("CREATE TABLE")),
      false,
    );
  }
});

test("a failed initialization is not silently replaced on retry", async () => {
  const failure = new Error("write failed");
  const { state, calls, open } = fixture({ execError: failure, version: null });
  await assert.rejects(open(), failure);
  state.execError = undefined;
  await assert.rejects(open(), /Unsupported or incomplete/);
  assert.equal(calls.filter((call) => call === "generateKey").length, 1);
});
