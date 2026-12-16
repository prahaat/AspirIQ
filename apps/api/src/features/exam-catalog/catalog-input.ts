import { validationError } from "../../platform/request-body";
import { type ErrorIssue, NODE_TYPES } from "./capabilities";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Parses a version path segment; `null` means "no such version". */
export function parseVersion(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,5}$/.test(value)) {
    return null;
  }
  return Number(value);
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code !== undefined && (code < 32 || code === 127);
  });
}

/** Collects field issues and throws them together as one 422 API error. */
export class FieldReader {
  readonly issues: ErrorIssue[] = [];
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

export const EXAM_CODE = /^[A-Z][A-Z0-9_-]{1,63}$/;
export const NODE_CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
export const LOCALE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/;
export const TITLE_BYTES = 200;
export const MAX_SORT_ORDER = 100000;

export function readNodeType(reader: FieldReader): string {
  const value = reader.pattern("nodeType", /^[a-z]{1,32}$/);
  if (value !== "" && !Object.hasOwn(NODE_TYPES, value)) {
    reader.issues.push({ field: "nodeType", issue: "unregistered-capability" });
  }
  return value;
}
