import { Injectable, Logger } from "@nestjs/common";
import type { QueryConfig } from "pg";
import { Database } from "./database";

const READINESS_QUERY = {
  text: "SELECT 1",
  query_timeout: 1000,
} as QueryConfig;

@Injectable()
export class DatabaseReadinessService {
  private readonly logger = new Logger(DatabaseReadinessService.name);
  private readonly database: Database;

  constructor(database: Database) {
    this.database = database;
  }

  async isReady(): Promise<boolean> {
    if (!this.database.configured) return false;
    try {
      await this.database.pool.query(READINESS_QUERY);
      return true;
    } catch {
      this.logger.warn("PostgreSQL readiness probe failed");
      return false;
    }
  }
}
