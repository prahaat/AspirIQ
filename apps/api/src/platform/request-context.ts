import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/** Minimal request and response shapes used by the Express adapter. */
export interface ContextRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  baseUrl?: string;
  route?: { path?: unknown };
  correlationId?: string;
}

export interface ContextResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  on(event: "finish", listener: () => void): void;
}

export type LogSink = (line: string) => void;

const requestStore = new AsyncLocalStorage<{ correlationId: string }>();

/** The current request's correlation ID, or null outside a request. */
export function currentCorrelationId(): string | null {
  return requestStore.getStore()?.correlationId ?? null;
}

export const CORRELATION_HEADER = "x-request-id";

// Accept a caller's ID only if it is short and cannot carry log injection.
const SAFE_INBOUND_ID = /^[A-Za-z0-9._:-]{8,128}$/;

export function resolveCorrelationId(
  inbound: string | string[] | undefined,
): string {
  const value = Array.isArray(inbound) ? inbound[0] : inbound;
  return value !== undefined && SAFE_INBOUND_ID.test(value)
    ? value
    : randomUUID();
}

/** The route template, never the raw URL, so path or query secrets stay out of logs. */
export function routeTemplate(request: ContextRequest): string {
  const path = request.route?.path;
  if (typeof path !== "string") return "unmatched";
  return `${request.baseUrl ?? ""}${path}`;
}

export function writeJsonLog(
  sink: LogSink,
  entry: Record<string, unknown>,
): void {
  sink(JSON.stringify({ time: new Date().toISOString(), ...entry }));
}

export const stdoutSink: LogSink = (line) => {
  process.stdout.write(`${line}\n`);
};

/**
 * Express middleware: assigns a correlation ID (from a safe X-Request-Id or a
 * new UUID), echoes it in the response header, and writes one JSON log line
 * per request with method, route template, status, duration and ID.
 */
export function requestContext(sink: LogSink = stdoutSink) {
  return (
    request: ContextRequest,
    response: ContextResponse,
    next: () => void,
  ): void => {
    const started = process.hrtime.bigint();
    const correlationId = resolveCorrelationId(
      request.headers[CORRELATION_HEADER],
    );
    request.correlationId = correlationId;
    response.setHeader("X-Request-Id", correlationId);
    response.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
      writeJsonLog(sink, {
        level: response.statusCode >= 500 ? "error" : "info",
        msg: "request",
        method: request.method,
        route: routeTemplate(request),
        status: response.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        correlationId,
      });
    });
    requestStore.run({ correlationId }, next);
  };
}
