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
