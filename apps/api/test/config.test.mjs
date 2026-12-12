import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigError, loadConfig } from "../dist/platform/config.js";

test("defaults apply when nothing is set", () => {
  const config = loadConfig({});
  assert.deepEqual(
    { ...config },
    {
      port: 3000,
      nodeEnv: undefined,
      authEnabled: false,
      databaseUrl: undefined,
      databasePoolMax: 10,
    },
  );
  assert.ok(Object.isFrozen(config));
});

test("valid values are parsed", () => {
  const config = loadConfig({
    PORT: "8080",
    NODE_ENV: "test",
    AUTH_ENABLED: "true",
    DATABASE_URL: "postgres://u:p@localhost:5432/aspiriq",
    DATABASE_POOL_MAX: "25",
  });
  assert.equal(config.port, 8080);
  assert.equal(config.nodeEnv, "test");
  assert.equal(config.authEnabled, true);
  assert.equal(config.databaseUrl, "postgres://u:p@localhost:5432/aspiriq");
  assert.equal(config.databasePoolMax, 25);
});

test("an empty DATABASE_URL means not configured", () => {
  assert.equal(loadConfig({ DATABASE_URL: "" }).databaseUrl, undefined);
});

test("invalid values fail with the key name", () => {
  const cases = [
    [{ PORT: "0" }, /^PORT /],
    [{ NODE_ENV: "staging" }, /^NODE_ENV /],
    [{ AUTH_ENABLED: "yes" }, /^AUTH_ENABLED /],
    [{ DATABASE_URL: "not a url" }, /^DATABASE_URL /],
    [{ DATABASE_URL: "mysql://localhost/aspiriq" }, /^DATABASE_URL /],
    [{ DATABASE_URL: "postgresql://localhost" }, /^DATABASE_URL /],
    [{ DATABASE_POOL_MAX: "0" }, /^DATABASE_POOL_MAX /],
    [{ DATABASE_POOL_MAX: "101" }, /^DATABASE_POOL_MAX /],
  ];
  for (const [env, pattern] of cases) {
    assert.throws(
      () => loadConfig(env),
      (error) => error instanceof ConfigError && pattern.test(error.message),
    );
  }
});

test("errors never echo the secret value", () => {
  const secret = "mysql://admin:s3cr3t-password@db/aspiriq";
  assert.throws(
    () => loadConfig({ DATABASE_URL: secret }),
    (error) => !error.message.includes("s3cr3t-password"),
  );
});
