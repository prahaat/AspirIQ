import { randomUUID } from "node:crypto";
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  private readonly adapterHost: HttpAdapterHost;

  constructor(adapterHost: HttpAdapterHost) {
    this.adapterHost = adapterHost;
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse();
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const correlationId = randomUUID();
    if (status >= 500) {
      this.logger.error(`Request failed; correlationId=${correlationId}`);
    }
    this.adapterHost.httpAdapter.reply(
      response,
      {
        error: {
          code:
            status === 404
              ? "not-found"
              : status >= 500
                ? "internal-error"
                : "request-error",
          message:
            status === 404
              ? "The requested resource was not found."
              : status >= 500
                ? "The request could not be completed."
                : "The request was not accepted.",
          correlationId,
        },
      },
      status,
    );
  }
}
