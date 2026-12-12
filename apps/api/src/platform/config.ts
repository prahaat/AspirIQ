export interface AppConfig {
  readonly port: number;
  readonly nodeEnv: string | undefined;
  readonly authEnabled: boolean;
  readonly databaseUrl: string | undefined;
  readonly databasePoolMax: number;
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
  });
}
