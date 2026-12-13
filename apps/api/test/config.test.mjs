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
      redisUrl: undefined,
      emailAdapter: "none",
      devMailboxDir: ".dev-mailbox",
      publicWebUrl: "http://localhost:3001",
      auth: {
        verificationTtlSeconds: 3600,
        passwordMinLength: 8,
        rateLimitWindowSeconds: 3600,
        registerLimitPerIp: 10,
        registerLimitPerEmail: 3,
        verifyLimitPerIp: 20,
        accessTokenTtlSeconds: 900,
        sessionTtlSeconds: 1209600,
        loginLimitPerIp: 20,
        loginLimitPerEmail: 5,
        hashConcurrency: 4,
        hashQueue: 16,
        refreshLimitPerIp: 60,
      },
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

test("auth policy, Redis and email settings can be changed", () => {
  const config = loadConfig({
    REDIS_URL: "redis://:secret@localhost:6379/0",
    EMAIL_ADAPTER: "dev-mailbox",
    DEV_MAILBOX_DIR: "/tmp/mailbox",
    PUBLIC_WEB_URL: "https://app.example.test",
    AUTH_VERIFICATION_TTL_SECONDS: "900",
    AUTH_PASSWORD_MIN_LENGTH: "12",
    AUTH_RATE_LIMIT_WINDOW_SECONDS: "600",
    AUTH_REGISTER_LIMIT_PER_IP: "5",
    AUTH_REGISTER_LIMIT_PER_EMAIL: "2",
    AUTH_VERIFY_LIMIT_PER_IP: "7",
    AUTH_ACCESS_TOKEN_TTL_SECONDS: "300",
    AUTH_SESSION_TTL_SECONDS: "86400",
    AUTH_LOGIN_LIMIT_PER_IP: "9",
    AUTH_LOGIN_LIMIT_PER_EMAIL: "4",
    AUTH_HASH_CONCURRENCY: "2",
    AUTH_HASH_QUEUE: "0",
    AUTH_REFRESH_LIMIT_PER_IP: "100",
  });
  assert.equal(config.redisUrl, "redis://:secret@localhost:6379/0");
  assert.equal(config.emailAdapter, "dev-mailbox");
  assert.equal(config.devMailboxDir, "/tmp/mailbox");
  assert.equal(config.publicWebUrl, "https://app.example.test");
  assert.deepEqual(
    { ...config.auth },
    {
      verificationTtlSeconds: 900,
      passwordMinLength: 12,
      rateLimitWindowSeconds: 600,
      registerLimitPerIp: 5,
      registerLimitPerEmail: 2,
      verifyLimitPerIp: 7,
      accessTokenTtlSeconds: 300,
      sessionTtlSeconds: 86400,
      loginLimitPerIp: 9,
      loginLimitPerEmail: 4,
      hashConcurrency: 2,
      hashQueue: 0,
      refreshLimitPerIp: 100,
    },
  );
  assert.ok(Object.isFrozen(config.auth));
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
    [{ REDIS_URL: "http://localhost:6379" }, /^REDIS_URL /],
    [{ REDIS_URL: "::" }, /^REDIS_URL /],
    [{ EMAIL_ADAPTER: "smtp" }, /^EMAIL_ADAPTER /],
    [
      { EMAIL_ADAPTER: "dev-mailbox", NODE_ENV: "production" },
      /^EMAIL_ADAPTER /,
    ],
    [{ PUBLIC_WEB_URL: "ftp://example.test" }, /^PUBLIC_WEB_URL /],
    [
      { AUTH_VERIFICATION_TTL_SECONDS: "299" },
      /^AUTH_VERIFICATION_TTL_SECONDS /,
    ],
    [
      { AUTH_VERIFICATION_TTL_SECONDS: "86401" },
      /^AUTH_VERIFICATION_TTL_SECONDS /,
    ],
    [{ AUTH_PASSWORD_MIN_LENGTH: "7" }, /^AUTH_PASSWORD_MIN_LENGTH /],
    [
      { AUTH_RATE_LIMIT_WINDOW_SECONDS: "59" },
      /^AUTH_RATE_LIMIT_WINDOW_SECONDS /,
    ],
    [{ AUTH_REGISTER_LIMIT_PER_IP: "0" }, /^AUTH_REGISTER_LIMIT_PER_IP /],
    [
      { AUTH_REGISTER_LIMIT_PER_EMAIL: "101" },
      /^AUTH_REGISTER_LIMIT_PER_EMAIL /,
    ],
    [{ AUTH_VERIFY_LIMIT_PER_IP: "abc" }, /^AUTH_VERIFY_LIMIT_PER_IP /],
    [
      { AUTH_ACCESS_TOKEN_TTL_SECONDS: "3601" },
      /^AUTH_ACCESS_TOKEN_TTL_SECONDS /,
    ],
    [{ AUTH_SESSION_TTL_SECONDS: "3599" }, /^AUTH_SESSION_TTL_SECONDS /],
    [{ AUTH_LOGIN_LIMIT_PER_IP: "0" }, /^AUTH_LOGIN_LIMIT_PER_IP /],
    [{ AUTH_LOGIN_LIMIT_PER_EMAIL: "101" }, /^AUTH_LOGIN_LIMIT_PER_EMAIL /],
    [{ AUTH_HASH_CONCURRENCY: "65" }, /^AUTH_HASH_CONCURRENCY /],
    [{ AUTH_HASH_QUEUE: "-1" }, /^AUTH_HASH_QUEUE /],
    [{ AUTH_REFRESH_LIMIT_PER_IP: "0" }, /^AUTH_REFRESH_LIMIT_PER_IP /],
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
