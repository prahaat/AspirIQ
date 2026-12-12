import { randomUUID } from "node:crypto";
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { ApiError, type ErrorDetail } from "./api-error";
import { DatabaseUnavailableError } from "./database";
import {
  type ContextRequest,
  type LogSink,
  stdoutSink,
  writeJsonLog,
} from "./request-context";

interface ErrorShape {
  code: string;
  message: string;
}

/** Default code and safe message per status (docs/api/v1.md §15.5). */
const OTHER_CLIENT_ERROR: ErrorShape = {
  code: "request-error",
  message: "The request was not accepted.",
};

const STATUS_ERRORS: Partial<Record<number, ErrorShape>> = {
  400: OTHER_CLIENT_ERROR,
  401: {
    code: "unauthorized",
    message: "Authentication is required or has expired.",
  },
  403: {
    code: "forbidden",
    message: "You do not have permission to do this.",
  },
  404: { code: "not-found", message: "The requested resource was not found." },
  409: {
    code: "conflict",
    message: "The request conflicts with the current state of the resource.",
  },
  422: {
    code: "validation-error",
    message: "The request failed validation.",
  },
  429: {
    code: "rate-limited",
    message: "Too many requests. Try again later.",
  },
  503: {
    code: "service-unavailable",
    message: "The service is temporarily unavailable. Try again later.",
  },
};

const INTERNAL_ERROR: ErrorShape = {
  code: "internal-error",
  message: "The request could not be completed.",
};

export function errorForStatus(status: number): ErrorShape {
  return (
    STATUS_ERRORS[status] ??
    (status >= 500 ? INTERNAL_ERROR : OTHER_CLIENT_ERROR)
  );
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly adapterHost: HttpAdapterHost;
  private readonly sink: LogSink;

  constructor(adapterHost: HttpAdapterHost, sink: LogSink = stdoutSink) {
    this.adapterHost = adapterHost;
    this.sink = sink;
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse();
    const request = http.getRequest?.() as ContextRequest | undefined;
    // An unconfigured database is a temporary outage, not a server bug.
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : exception instanceof DatabaseUnavailableError
          ? 503
          : 500;
    const correlationId = request?.correlationId ?? randomUUID();
    if (status >= 500) {
      // Log the exception type only: messages can carry SQL or personal data.
      writeJsonLog(this.sink, {
        level: "error",
        msg: "request failed",
        status,
        errorType:
          exception instanceof Error ? exception.constructor.name : "unknown",
        correlationId,
      });
    }
    let shape = errorForStatus(status);
    let details: readonly ErrorDetail[] | undefined;
    if (exception instanceof ApiError) {
      shape = { code: exception.code, message: exception.safeMessage };
      details = exception.details;
    }
    this.adapterHost.httpAdapter.reply(
      response,
      {
        error: {
          code: shape.code,
          message: shape.message,
          ...(details === undefined ? {} : { details }),
          correlationId,
        },
      },
      status,
    );
  }
}
