import type { PoolClient } from "pg";
import { currentCorrelationId } from "./request-context";

/**
 * A privileged action to record (backlog AZ-1, docs/api/v1.md §17.3).
 * `details` is redacted before it is stored; still, pass only what a reviewer
 * needs (codes, version numbers, changed field names), never request bodies.
 */
export interface AuditEvent {
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  scope?: { type: "exam"; id: string };
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY =
  /pass(word|phrase)?|secret|token|hash|otp|credential|answer|key$|correct/i;
const MAX_STRING = 200;
const MAX_ITEMS = 50;
const MAX_DEPTH = 4;
const MAX_BYTES = 4096;
export const REDACTED = "[redacted]";

function redactValue(value: unknown, depth: number): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (depth >= MAX_DEPTH) return REDACTED;
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ITEMS)
      .map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value).slice(0, MAX_ITEMS)) {
      out[key] = SENSITIVE_KEY.test(key)
        ? REDACTED
        : redactValue(entry, depth + 1);
    }
    return out;
  }
  return REDACTED;
}

/**
 * Removes values under secret-looking keys, bounds strings, arrays and depth,
 * and caps the whole object at 4 KB (larger details become `{truncated:true}`).
 */
export function redactDetails(
  details: Record<string, unknown> = {},
): Record<string, unknown> {
  const redacted = redactValue(details, 0) as Record<string, unknown>;
  return Buffer.byteLength(JSON.stringify(redacted), "utf8") > MAX_BYTES
    ? { truncated: true }
    : redacted;
}

/**
 * Appends an audit row on the caller's transaction, so the event commits or
 * rolls back with the change it describes.
 */
export async function recordAudit(
  client: PoolClient,
  event: AuditEvent,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_event
       (actor_user_id, action, resource_type, resource_id, scope_type,
        scope_id, request_id, details_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      event.actorUserId,
      event.action,
      event.resourceType,
      event.resourceId,
      event.scope?.type ?? "global",
      event.scope?.id ?? null,
      currentCorrelationId(),
      JSON.stringify(redactDetails(event.details)),
    ],
  );
}
