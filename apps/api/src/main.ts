import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory, HttpAdapterHost } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./platform/app.module";
import { HttpExceptionFilter } from "./platform/http-exception.filter";
import { assertProductionAuthDisabled } from "./features/identity/auth-config";
import { loadConfig, parsePort } from "./platform/config";

export { parsePort };

export async function createApp() {
  // Validate configuration before any module is constructed so a bad value
  // fails startup with a message that names the key, never the value.
  loadConfig();
  assertProductionAuthDisabled();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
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
