import { createHash } from "node:crypto";
import { Logger, OnModuleDestroy } from "@nestjs/common";
import { createClient } from "@redis/client";

export interface RateDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface RateLimiter {
  /** Counts one attempt for `key` in a fixed window and says whether it is allowed. */
  consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateDecision>;
}

export const RATE_LIMITER = Symbol("RATE_LIMITER");

/** Raised when limits cannot be checked. Callers must fail closed. */
export class RateLimiterUnavailableError extends Error {
  constructor() {
    super("Rate limiting is unavailable");
    this.name = "RateLimiterUnavailableError";
  }
}

/** Hashes identifiers (emails, IPs) so raw personal data never becomes a Redis key. */
export function rateKey(scope: string, identifier: string): string {
  const digest = createHash("sha256")
    .update(identifier.toLowerCase(), "utf8")
    .digest("base64url");
  return `aspiriq:rl:${scope}:${digest}`;
}

/** Used when REDIS_URL is not set: every check fails closed. */
export class UnavailableRateLimiter implements RateLimiter {
  consume(): Promise<RateDecision> {
    return Promise.reject(new RateLimiterUnavailableError());
  }
}

/** The subset of the Redis client this limiter needs, so tests can fake it. */
export interface RedisCounterClient {
  readonly isReady: boolean;
  multi(): {
    incr(key: string): unknown;
    expire(key: string, seconds: number, mode: "NX"): unknown;
    ttl(key: string): unknown;
    exec(): Promise<unknown[]>;
  };
}

export class RedisRateLimiter implements RateLimiter {
  private readonly client: RedisCounterClient;

  constructor(client: RedisCounterClient) {
    this.client = client;
  }

  async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateDecision> {
    if (!this.client.isReady) throw new RateLimiterUnavailableError();
    let replies: unknown[];
    try {
      const transaction = this.client.multi();
      transaction.incr(key);
      transaction.expire(key, windowSeconds, "NX");
      transaction.ttl(key);
      replies = await transaction.exec();
    } catch {
      throw new RateLimiterUnavailableError();
    }
    const count = Number(replies[0]);
    const ttl = Number(replies[2]);
    if (!Number.isSafeInteger(count)) throw new RateLimiterUnavailableError();
    return {
      allowed: count <= limit,
      retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
    };
  }
}

/** Owns the Redis connection. It connects in the background so startup never waits on Redis. */
export class RedisConnection implements OnModuleDestroy {
  private readonly logger = new Logger(RedisConnection.name);
  readonly client: ReturnType<typeof createClient>;

  constructor(url: string) {
    this.client = createClient({
      url,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: (retries: number) => Math.min(retries * 200, 5000),
      },
    });
    this.client.on("error", () => {
      this.logger.warn("Redis connection error");
    });
    this.client.connect().catch(() => {
      this.logger.warn("Redis is not reachable yet");
    });
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
