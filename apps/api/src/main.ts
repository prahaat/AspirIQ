import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory, HttpAdapterHost } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./platform/app.module";
import type { PlatformOverrides } from "./platform/platform.module";
import { HttpExceptionFilter } from "./platform/http-exception.filter";
import {
  type LogSink,
  requestContext,
  stdoutSink,
} from "./platform/request-context";
import { assertProductionAuthDisabled } from "./features/identity/auth-config";
import { loadConfig, parsePort } from "./platform/config";

export { parsePort };

export interface CreateAppOptions {
  /** Where JSON log lines go; defaults to stdout. */
  logSink?: LogSink;
  /** Replacement infrastructure adapters (tests only). */
  overrides?: PlatformOverrides;
}

export async function createApp(options: CreateAppOptions = {}) {
  const sink = options.logSink ?? stdoutSink;
  // Validate configuration before any module is constructed so a bad value
  // fails startup with a message that names the key, never the value.
  loadConfig();
  assertProductionAuthDisabled();
  const app = await NestFactory.create(AppModule.forRoot(options.overrides), {
    logger: ["error", "warn"],
  });
  app.use(requestContext(sink));
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost), sink));
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("AspirIQ API").setVersion("1").build(),
  );
  SwaggerModule.setup("api/docs", app, document, {
    jsonDocumentUrl: "api/docs/openapi.json",
  });
  return app;
}

async function bootstrap(): Promise<void> {
  const { port } = loadConfig();
  const app = await createApp();
  await app.listen(port, "0.0.0.0");
}

if (require.main === module) {
  bootstrap().catch((error: unknown) => {
    Logger.error(
      error instanceof Error ? error.message : "API startup failed",
      "Bootstrap",
    );
    process.exitCode = 1;
  });
}
