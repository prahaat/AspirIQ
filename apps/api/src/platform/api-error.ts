import { HttpException } from "@nestjs/common";

export interface ErrorDetail {
  field: string;
  issue: string;
}

/**
 * A deliberate API error with a stable code and a safe message, per
 * docs/api/v1.md §15.5. Never put exception text, secrets or answer keys in
 * `message` or `details`.
 */
export class ApiError extends HttpException {
  readonly code: string;
  readonly safeMessage: string;
  readonly details: readonly ErrorDetail[] | undefined;

  constructor(
    status: number,
    code: string,
    safeMessage: string,
    details?: readonly ErrorDetail[],
  ) {
    super(safeMessage, status);
    if (!/^[a-z][a-z0-9-]*$/.test(code)) {
      throw new Error("ApiError code must be lower-kebab-case");
    }
    this.code = code;
    this.safeMessage = safeMessage;
    this.details = details;
  }
}
