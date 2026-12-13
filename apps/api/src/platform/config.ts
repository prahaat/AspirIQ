export interface AppConfig {
  readonly port: number;
  readonly nodeEnv: string | undefined;
  readonly authEnabled: boolean;
  readonly databaseUrl: string | undefined;
  readonly databasePoolMax: number;
  readonly redisUrl: string | undefined;
  readonly emailAdapter: "none" | "dev-mailbox";
  readonly devMailboxDir: string;
  readonly publicWebUrl: string;
  readonly auth: AuthPolicy;
}

/**
 * Placeholder authentication policy. These defaults are safety values chosen
 * for development, not approved policy (backlog E0-4). Every value can be
 * changed through the environment without a code change.
 */
export interface AuthPolicy {
  readonly verificationTtlSeconds: number;
  readonly passwordMinLength: number;
  readonly rateLimitWindowSeconds: number;
  readonly registerLimitPerIp: number;
  readonly registerLimitPerEmail: number;
  readonly verifyLimitPerIp: number;
  readonly accessTokenTtlSeconds: number;
  readonly sessionTtlSeconds: number;
  readonly loginLimitPerIp: number;
  readonly loginLimitPerEmail: number;
  readonly hashConcurrency: number;
  readonly hashQueue: number;
  readonly refreshLimitPerIp: number;
}

export class ConfigError extends Error {
  constructor(key: string, requirement: string) {
    super(`${key} ${requirement}`);
    this.name = "ConfigError";
  }
}

const NODE_ENVS = new Set(["development", "test", "production"]);

function boundedInteger(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = env[key];
  if (value === undefined) return fallback;
  if (!/^[0-9]+$/.test(value)) {
    throw new ConfigError(key, `must be an integer from ${min} to ${max}`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new ConfigError(key, `must be an integer from ${min} to ${max}`);
  }
  return parsed;
}

export function parsePort(value: string | undefined): number {
  return boundedInteger({ PORT: value }, "PORT", 3000, 1, 65535);
}

function parseBoolean(env: NodeJS.ProcessEnv, key: string): boolean {
  const value = env[key];
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new ConfigError(key, 'must be "true" or "false"');
}

function parseDatabaseUrl(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError("DATABASE_URL", "must be a valid URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new ConfigError(
      "DATABASE_URL",
      "must use postgres:// or postgresql://",
    );
  }
  if (url.pathname.length < 2) {
    throw new ConfigError("DATABASE_URL", "must name a database");
  }
  return value;
}

function parseUrl(
  env: NodeJS.ProcessEnv,
  key: string,
  protocols: readonly string[],
  fallback?: string,
): string | undefined {
  const value = env[key];
  if (value === undefined || value === "") return fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(key, "must be a valid URL");
  }
  if (!protocols.includes(url.protocol)) {
    throw new ConfigError(
      key,
      `must use ${protocols.map((p) => `${p}//`).join(" or ")}`,
    );
  }
  return value;
}

function parseEmailAdapter(
  env: NodeJS.ProcessEnv,
  nodeEnv: string | undefined,
): AppConfig["emailAdapter"] {
  const value = env.EMAIL_ADAPTER;
  if (value === undefined || value === "none") return "none";
  if (value !== "dev-mailbox") {
    throw new ConfigError("EMAIL_ADAPTER", 'must be "none" or "dev-mailbox"');
  }
  if (nodeEnv === "production") {
    throw new ConfigError(
      "EMAIL_ADAPTER",
      "cannot be dev-mailbox in production",
    );
  }
  return value;
}

function parseAuthPolicy(env: NodeJS.ProcessEnv): AuthPolicy {
  return Object.freeze({
    verificationTtlSeconds: boundedInteger(
      env,
      "AUTH_VERIFICATION_TTL_SECONDS",
      3600,
      300,
      86_400,
    ),
    passwordMinLength: boundedInteger(
      env,
      "AUTH_PASSWORD_MIN_LENGTH",
      8,
      8,
      128,
    ),
    rateLimitWindowSeconds: boundedInteger(
      env,
      "AUTH_RATE_LIMIT_WINDOW_SECONDS",
      3600,
      60,
      86_400,
    ),
    registerLimitPerIp: boundedInteger(
      env,
      "AUTH_REGISTER_LIMIT_PER_IP",
      10,
      1,
      1000,
    ),
    registerLimitPerEmail: boundedInteger(
      env,
      "AUTH_REGISTER_LIMIT_PER_EMAIL",
      3,
      1,
      100,
    ),
    verifyLimitPerIp: boundedInteger(
      env,
      "AUTH_VERIFY_LIMIT_PER_IP",
      20,
      1,
      1000,
    ),
    accessTokenTtlSeconds: boundedInteger(
      env,
      "AUTH_ACCESS_TOKEN_TTL_SECONDS",
      900,
      60,
      3600,
    ),
    sessionTtlSeconds: boundedInteger(
      env,
      "AUTH_SESSION_TTL_SECONDS",
      1_209_600,
      3600,
      2_592_000,
    ),
    loginLimitPerIp: boundedInteger(
      env,
      "AUTH_LOGIN_LIMIT_PER_IP",
      20,
      1,
      1000,
    ),
    loginLimitPerEmail: boundedInteger(
      env,
      "AUTH_LOGIN_LIMIT_PER_EMAIL",
      5,
      1,
      100,
    ),
    hashConcurrency: boundedInteger(env, "AUTH_HASH_CONCURRENCY", 4, 1, 64),
    hashQueue: boundedInteger(env, "AUTH_HASH_QUEUE", 16, 0, 1000),
    refreshLimitPerIp: boundedInteger(
      env,
      "AUTH_REFRESH_LIMIT_PER_IP",
      60,
      1,
      10_000,
    ),
  });
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV;
  if (nodeEnv !== undefined && !NODE_ENVS.has(nodeEnv)) {
    throw new ConfigError(
      "NODE_ENV",
      "must be development, test or production when set",
    );
  }
  return Object.freeze({
    port: parsePort(env.PORT),
    nodeEnv,
    authEnabled: parseBoolean(env, "AUTH_ENABLED"),
    databaseUrl: parseDatabaseUrl(env.DATABASE_URL),
    databasePoolMax: boundedInteger(env, "DATABASE_POOL_MAX", 10, 1, 100),
    redisUrl: parseUrl(env, "REDIS_URL", ["redis:", "rediss:"]),
    emailAdapter: parseEmailAdapter(env, nodeEnv),
    devMailboxDir: env.DEV_MAILBOX_DIR || ".dev-mailbox",
    publicWebUrl: parseUrl(
      env,
      "PUBLIC_WEB_URL",
      ["http:", "https:"],
      "http://localhost:3001",
    ) as string,
    auth: parseAuthPolicy(env),
  });
}
