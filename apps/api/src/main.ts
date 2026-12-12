import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory, HttpAdapterHost } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./platform/app.module";
import { HttpExceptionFilter } from "./platform/http-exception.filter";
import { assertProductionAuthDisabled } from "./features/identity/auth-config";

export function parsePort(value: string | undefined): number {
  if (value === undefined) return 3000;
  if (!/^[0-9]+$/.test(value))
    throw new Error("PORT must be an integer from 1 to 65535");
  const port = Number(value);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }
  return port;
}

export async function createApp() {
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
  const port = parsePort(process.env.PORT);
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
