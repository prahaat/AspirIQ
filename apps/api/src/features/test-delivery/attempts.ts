import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";

/**
 * PLACEHOLDER (REQ-003 open question): saves are accepted this long after
 * the deadline so an answer sent just before time runs out is not lost.
 * Migration 0012's trigger uses the same value.
 */
export const SAVE_GRACE_SECONDS = 15;

export class AttemptNotFoundError extends Error {
  constructor() {
    super("Attempt, test or question not found");
    this.name = "AttemptNotFoundError";
  }
}

export type AttemptConflictReason =
  | "attempt-expired"
  | "attempt-submitted"
  | "attempt-in-progress"
  | "revision-conflict"
  | "idempotency-key-reused";

export class AttemptConflictError extends Error {
  readonly reason: AttemptConflictReason;
  readonly currentRevision: number | undefined;

  constructor(reason: AttemptConflictReason, currentRevision?: number) {
    super(`Attempt conflict: ${reason}`);
    this.name = "AttemptConflictError";
    this.reason = reason;
    this.currentRevision = currentRevision;
  }
}

export class AnswerValidationError extends Error {
  constructor() {
    super("The selected option is not part of this question");
    this.name = "AnswerValidationError";
  }
}

export type AttemptStatus = "in_progress" | "expired" | "submitted";

export interface AttemptSummary {
  attemptId: string;
  testId: string;
  status: AttemptStatus;
  startedAt: Date;
  deadlineAt: Date;
  serverTime: Date;
}

export interface SavedResponse {
  questionVersionId: string;
  selectedOptionId: string | null;
  markedForReview: boolean;
  revision: number;
  savedAt: Date;
}

export interface AttemptView extends AttemptSummary {
  responses: SavedResponse[];
}

export interface ResponseInput {
  expectedRevision: number;
  selectedOptionId: string | null;
  markedForReview: boolean;
}

export interface AttemptRow {
  attemptId: string;
  testId: string;
  status: "in_progress" | "submitted";
  startedAt: Date;
  deadlineAt: Date;
  serverTime: Date;
}

export const ATTEMPT_COLUMNS = `a.id AS "attemptId", a.test_id AS "testId", a.status,
  a.started_at AS "startedAt", a.deadline_at AS "deadlineAt",
  clock_timestamp() AS "serverTime"`;

const RESPONSE_COLUMNS = `question_version_id AS "questionVersionId",
  selected_option_id AS "selectedOptionId",
  marked_for_review AS "markedForReview", revision, saved_at AS "savedAt"`;

export function summary(row: AttemptRow): AttemptSummary {
  return {
    ...row,
    status:
      row.status === "in_progress" && row.serverTime > row.deadlineAt
        ? "expired"
        : row.status,
  };
}

/** True once saves are no longer accepted (deadline plus grace). */
export function pastGrace(row: AttemptRow): boolean {
  return (
    row.serverTime.getTime() >
    row.deadlineAt.getTime() + SAVE_GRACE_SECONDS * 1000
  );
}

/** Hash of what a save asked for, so a reused key with new content is caught. */
export function requestHash(questionVersionId: string, input: ResponseInput) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        questionVersionId,
        input.expectedRevision,
        input.selectedOptionId,
        input.markedForReview,
      ]),
    )
    .digest("hex");
}

/**
 * Attempts and saved responses (backlog TS-2, REQ-003 AC-3). The server owns
 * the clock: the deadline is fixed when the attempt starts. Placeholder rules
 * until the Product Owner decides: one attempt per test, no pause, a
 * `SAVE_GRACE_SECONDS` grace for in-flight saves.
 */
export class Attempts {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  /** Starts the test's attempt, or returns the existing one. */
  async start(
    actorId: string,
    testId: string,
  ): Promise<{ attempt: AttemptSummary; created: boolean }> {
    return withTransaction(this.pool, async (client) => {
      const tests = await client.query<{
        durationSeconds: number;
        examId: string;
      }>(
        `SELECT duration_seconds AS "durationSeconds", exam_id AS "examId"
         FROM test WHERE id = $1 AND user_id = $2 FOR SHARE`,
        [testId, actorId],
      );
      const test = tests.rows[0];
      if (!test) throw new AttemptNotFoundError();
      const inserted = await client.query<AttemptRow>(
        `INSERT INTO attempt (test_id, user_id, deadline_at)
         VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))
         ON CONFLICT (test_id) DO NOTHING
         RETURNING id AS "attemptId", test_id AS "testId", status,
                   started_at AS "startedAt", deadline_at AS "deadlineAt",
                   clock_timestamp() AS "serverTime"`,
        [testId, actorId, test.durationSeconds],
      );
      const created = inserted.rows[0];
      if (created) {
        await recordAudit(client, {
          actorUserId: actorId,
          action: "attempt.started",
          resourceType: "attempt",
          resourceId: created.attemptId,
          scope: { type: "exam", id: test.examId },
          details: {
            testId,
            deadlineAt: created.deadlineAt.toISOString(),
          },
        });
        return { attempt: summary(created), created: true };
      }
      const existing = await client.query<AttemptRow>(
        `SELECT ${ATTEMPT_COLUMNS} FROM attempt a WHERE a.test_id = $1`,
        [testId],
      );
      const row = existing.rows[0];
      if (!row) throw new Error("Attempt vanished after conflict");
      return { attempt: summary(row), created: false };
    });
  }

  /** The owner's attempt with every saved response. */
  async get(actorId: string, attemptId: string): Promise<AttemptView> {
    const attempts = await this.pool.query<AttemptRow>(
      `SELECT ${ATTEMPT_COLUMNS} FROM attempt a
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, actorId],
    );
    const row = attempts.rows[0];
    if (!row) throw new AttemptNotFoundError();
    const responses = await this.pool.query<SavedResponse>(
      `SELECT ${RESPONSE_COLUMNS} FROM attempt_response
       WHERE attempt_id = $1
       ORDER BY question_version_id`,
      [attemptId],
    );
    return { ...summary(row), responses: responses.rows };
  }

  /**
   * Saves one response. A retry with the same `Idempotency-Key` and body
   * returns the stored response; a stale `expectedRevision` is refused
   * without overwriting newer data.
   */
  async save(
    actorId: string,
    attemptId: string,
    questionVersionId: string,
    idempotencyKey: string,
    input: ResponseInput,
  ): Promise<{ response: SavedResponse; replayed: boolean }> {
    const hash = requestHash(questionVersionId, input);
    return withTransaction(this.pool, async (client) => {
      // Locking the attempt serialises one student's saves, so two first
      // saves of the same question cannot both insert.
      const attempts = await client.query<AttemptRow>(
        `SELECT ${ATTEMPT_COLUMNS} FROM attempt a
         WHERE a.id = $1 AND a.user_id = $2
         FOR UPDATE`,
        [attemptId, actorId],
      );
      const attempt = attempts.rows[0];
      if (!attempt) throw new AttemptNotFoundError();

      const items = await client.query<{
        options: Array<{ id: string }>;
      }>(
        `SELECT v.options_json AS options
         FROM test_item i JOIN question_version v ON v.id = i.question_version_id
         WHERE i.test_id = $1 AND i.question_version_id = $2`,
        [attempt.testId, questionVersionId],
      );
      const item = items.rows[0];
      if (!item) throw new AttemptNotFoundError();

      const current = await this.locked(client, attemptId, questionVersionId);
      if (current && current.idempotencyKey === idempotencyKey) {
        if (current.requestHash !== hash) {
          throw new AttemptConflictError("idempotency-key-reused");
        }
        return { response: current.response, replayed: true };
      }
      if (attempt.status === "submitted") {
        throw new AttemptConflictError("attempt-submitted");
      }
      if (pastGrace(attempt)) {
        throw new AttemptConflictError("attempt-expired");
      }
      const currentRevision = current?.response.revision ?? 0;
      if (input.expectedRevision !== currentRevision) {
        throw new AttemptConflictError("revision-conflict", currentRevision);
      }
      if (
        input.selectedOptionId !== null &&
        !item.options.some((option) => option.id === input.selectedOptionId)
      ) {
        throw new AnswerValidationError();
      }

      const params = [
        attemptId,
        attempt.testId,
        questionVersionId,
        input.selectedOptionId,
        input.markedForReview,
        idempotencyKey,
        hash,
      ];
      const saved = current
        ? await client.query<SavedResponse>(
            `UPDATE attempt_response
             SET selected_option_id = $4, marked_for_review = $5,
                 revision = revision + 1, idempotency_key = $6,
                 request_hash = $7, saved_at = clock_timestamp()
             WHERE attempt_id = $1 AND test_id = $2
               AND question_version_id = $3
             RETURNING ${RESPONSE_COLUMNS}`,
            params,
          )
        : await client.query<SavedResponse>(
            `INSERT INTO attempt_response
               (attempt_id, test_id, question_version_id, selected_option_id,
                marked_for_review, revision, idempotency_key, request_hash)
             VALUES ($1, $2, $3, $4, $5, 1, $6, $7)
             RETURNING ${RESPONSE_COLUMNS}`,
            params,
          );
      const response = saved.rows[0];
      if (!response) throw new Error("Response save returned no row");
      return { response, replayed: false };
    });
  }

  private async locked(
    client: PoolClient,
    attemptId: string,
    questionVersionId: string,
  ): Promise<{
    response: SavedResponse;
    idempotencyKey: string;
    requestHash: string;
  } | null> {
    const result = await client.query<
      SavedResponse & { idempotencyKey: string; requestHash: string }
    >(
      `SELECT ${RESPONSE_COLUMNS}, idempotency_key AS "idempotencyKey",
              request_hash AS "requestHash"
       FROM attempt_response
       WHERE attempt_id = $1 AND question_version_id = $2
       FOR UPDATE`,
      [attemptId, questionVersionId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const { idempotencyKey, requestHash: stored, ...response } = row;
    return { response, idempotencyKey, requestHash: stored };
  }
}
