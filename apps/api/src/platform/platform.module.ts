import {
  type DynamicModule,
  Global,
  Module,
  type Provider,
} from "@nestjs/common";
import { type AppConfig, loadConfig } from "./config";
import { Database } from "./database";
import { HASH_LIMITER, HashLimiter } from "./hash-limiter";
import {
  DevMailboxEmailSender,
  DisabledEmailSender,
  EMAIL_SENDER,
  type EmailSender,
} from "./email-sender";
import {
  RATE_LIMITER,
  type RateLimiter,
  RedisConnection,
  RedisRateLimiter,
  UnavailableRateLimiter,
} from "./rate-limiter";

export const APP_CONFIG = Symbol("APP_CONFIG");

/** Replacements for infrastructure adapters, used by tests. */
export interface PlatformOverrides {
  rateLimiter?: RateLimiter;
  emailSender?: EmailSender;
}

const REDIS_CONNECTION = Symbol("REDIS_CONNECTION");

@Global()
@Module({})
export class PlatformModule {
  static forRoot(overrides: PlatformOverrides = {}): DynamicModule {
    const providers: Provider[] = [
      { provide: APP_CONFIG, useFactory: () => loadConfig() },
      {
        provide: Database,
        useFactory: (config: AppConfig) => new Database(config),
        inject: [APP_CONFIG],
      },
      {
        provide: REDIS_CONNECTION,
        useFactory: (config: AppConfig) =>
          overrides.rateLimiter === undefined && config.redisUrl !== undefined
            ? new RedisConnection(config.redisUrl)
            : null,
        inject: [APP_CONFIG],
      },
      {
        provide: RATE_LIMITER,
        useFactory: (connection: RedisConnection | null) =>
          overrides.rateLimiter ??
          (connection === null
            ? new UnavailableRateLimiter()
            : new RedisRateLimiter(connection.client)),
        inject: [REDIS_CONNECTION],
      },
      {
        provide: EMAIL_SENDER,
        useFactory: (config: AppConfig) =>
          overrides.emailSender ??
          (config.emailAdapter === "dev-mailbox"
            ? new DevMailboxEmailSender(
                config.devMailboxDir,
                config.publicWebUrl,
              )
            : new DisabledEmailSender()),
        inject: [APP_CONFIG],
      },
      {
        provide: HASH_LIMITER,
        useFactory: (config: AppConfig) =>
          new HashLimiter(config.auth.hashConcurrency, config.auth.hashQueue),
        inject: [APP_CONFIG],
      },
    ];
    return {
      module: PlatformModule,
      providers,
      exports: [APP_CONFIG, Database, RATE_LIMITER, EMAIL_SENDER, HASH_LIMITER],
    };
  }
}
