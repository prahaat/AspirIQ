import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { Database } from "../dist/platform/database.js";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for database readiness tests");
}
const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^aspiriq_test_[a-z0-9_]+$/.test(database)) {
  throw new Error(
    "Database readiness tests require an aspiriq_test_* database",
  );
}

let app;
let base;

before(async () => {
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
});

test("readiness succeeds when PostgreSQL responds", async () => {
  const response = await fetch(`${base}/api/v1/health/ready`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { status: "ok" } });
});

test("feature services share the composition root pool", async () => {
  const database = app.get(Database);
  assert.equal(database.configured, true);
  const result = await database.pool.query("SELECT 1 AS ok");
  assert.equal(result.rows[0].ok, 1);
});
