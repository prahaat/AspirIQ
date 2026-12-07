import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Pool } from "pg";

@Injectable()
export class DatabaseReadinessService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseReadinessService.name);
  private readonly pool: Pool | undefined;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (connectionString) {
      this.pool = new Pool({
        connectionString,
        max: 1,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      });
      this.pool.on("error", () => {
        this.logger.warn("PostgreSQL pool connection error");
      });
    } else {
      this.pool = undefined;
    }
  }

  async isReady(): Promise<boolean> {
    if (!this.pool) return false;

    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      this.logger.warn("PostgreSQL readiness probe failed");
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }
}
