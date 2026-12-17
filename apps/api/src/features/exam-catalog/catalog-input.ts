import { FieldReader } from "../../platform/request-body";
import { NODE_TYPES } from "./capabilities";

export { FieldReader, isUuid } from "../../platform/request-body";

/** Parses a version path segment; `null` means "no such version". */
export function parseVersion(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,5}$/.test(value)) {
    return null;
  }
  return Number(value);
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
