import { Global, Module } from "@nestjs/common";
import { type AppConfig, loadConfig } from "./config";
import { Database } from "./database";

export const APP_CONFIG = Symbol("APP_CONFIG");

@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    {
      provide: Database,
      useFactory: (config: AppConfig) => new Database(config),
      inject: [APP_CONFIG],
    },
  ],
  exports: [APP_CONFIG, Database],
})
export class PlatformModule {}
