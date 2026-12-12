import { Logger, OnModuleDestroy } from "@nestjs/common";
import { Pool } from "pg";
import type { AppConfig } from "./config";

export class DatabaseUnavailableError extends Error {
  constructor() {
    super("PostgreSQL is not configured");
    this.name = "DatabaseUnavailableError";
  }
}

function unavailablePool(): Pool {
  const reject = () => Promise.reject(new DatabaseUnavailableError());
  return {
    query: reject,
    connect: reject,
    end: () => Promise.resolve(),
    on: () => undefined,
  } as unknown as Pool;
}

/** Owns the single PostgreSQL pool shared by all features. */
export class Database implements OnModuleDestroy {
  private readonly logger = new Logger(Database.name);
  readonly configured: boolean;
  readonly pool: Pool;

  constructor(config: Pick<AppConfig, "databaseUrl" | "databasePoolMax">) {
    if (config.databaseUrl === undefined) {
      this.configured = false;
      this.pool = unavailablePool();
      return;
    }
    this.configured = true;
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: config.databasePoolMax,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30_000,
    });
    this.pool.on("error", () => {
      this.logger.warn("PostgreSQL idle client error");
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
