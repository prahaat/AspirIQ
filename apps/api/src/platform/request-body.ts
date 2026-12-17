import { ApiError, type ErrorDetail } from "./api-error";

export function validationError(details: readonly ErrorDetail[]): ApiError {
  return new ApiError(
    422,
    "validation-error",
    "The request failed validation.",
    details,
  );
}

/** Rejects anything but a plain object with only the allowed keys. */
export function readBody(
  body: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw validationError([{ field: "body", issue: "must-be-object" }]);
  }
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw validationError(
      unknown
        .slice(0, 5)
        .map(() => ({ field: "body", issue: "unknown-field" })),
    );
  }
  return body as Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code !== undefined && (code < 32 || code === 127);
  });
}

/** Collects field issues and throws them together as one 422 API error. */
export class FieldReader {
  readonly issues: ErrorDetail[] = [];
  private readonly body: Record<string, unknown>;

  constructor(body: Record<string, unknown>) {
    this.body = body;
  }

  has(field: string): boolean {
    return this.body[field] !== undefined;
  }

  pattern(field: string, pattern: RegExp): string {
    const value = this.body[field];
    if (typeof value !== "string" || !pattern.test(value)) {
      this.issues.push({ field, issue: "invalid" });
      return "";
    }
    return value;
  }

  text(field: string, maxBytes: number): string {
    const raw = this.body[field];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (
      value === "" ||
      Buffer.byteLength(value, "utf8") > maxBytes ||
      hasControlCharacters(value)
    ) {
      this.issues.push({ field, issue: "invalid" });
    }
    return value;
  }

  integer(field: string, min: number, max: number): number {
    const value = this.body[field];
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    ) {
      this.issues.push({ field, issue: "invalid" });
      return min;
    }
    return value;
  }

  done(): void {
    if (this.issues.length > 0) {
      throw validationError(this.issues.slice(0, 5));
    }
  }
}
