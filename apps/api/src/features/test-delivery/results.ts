import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import {
  ATTEMPT_COLUMNS,
  AttemptConflictError,
  AttemptNotFoundError,
  type AttemptRow,
  pastGrace,
} from "./attempts";
import {
  type Outcome,
  scoreAttempt,
  type ScoringItem,
  type SectionScore,
} from "./scoring";

export type SubmitReason = "student" | "expired";

export interface AttemptResult {
  attemptId: string;
  testId: string;
  scoringVersion: string;
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracyPercent: number | null;
  timeTakenSeconds: number;
  sections: SectionScore[];
  submittedAt: Date;
  submitReason: SubmitReason;
  scoredAt: Date;
}

export interface ReviewItem {
  position: number;
  questionVersionId: string;
  sectionCode: string;
  marks: number;
  negativeMarks: number;
  stem: string;
  options: Array<{ id: string; text: string }>;
  selectedOptionId: string | null;
  correctOptionId: string;
  outcome: Outcome;
  awarded: number;
}

/** Seconds from start to submission, capped at the deadline. */
export function timeTakenSeconds(
  startedAt: Date,
  deadlineAt: Date,
  submittedAt: Date,
): number {
  const end = Math.min(submittedAt.getTime(), deadlineAt.getTime());
  return Math.max(0, Math.floor((end - startedAt.getTime()) / 1000));
}

const RESULT_COLUMNS = `a.id AS "attemptId", a.test_id AS "testId",
  r.scoring_version AS "scoringVersion", r.score, r.max_score AS "maxScore",
  r.correct_count AS "correctCount", r.incorrect_count AS "incorrectCount",
  r.skipped_count AS "skippedCount", r.accuracy_percent AS "accuracyPercent",
  r.time_taken_seconds AS "timeTakenSeconds", r.sections_json AS sections,
  a.submitted_at AS "submittedAt", a.submit_reason AS "submitReason",
  r.scored_at AS "scoredAt"`;

/**
 * Submission, scoring and review (backlog TS-3, REQ-003 AC-4, REQ-008 AC-4).
 * Scoring happens once, inside the submit transaction, from the stored test
 * snapshot and answer keys; a repeated submit returns the stored result.
 * PLACEHOLDER rules until the Product Owner decides: an expired attempt is
 * submitted (reason `expired`) when the student submits or opens the result;
 * review opens as soon as the attempt is submitted.
 */
export class Results {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async lockAttempt(
    client: PoolClient,
    actorId: string,
    attemptId: string,
  ): Promise<AttemptRow> {
    const result = await client.query<AttemptRow>(
      `SELECT ${ATTEMPT_COLUMNS} FROM attempt a
       WHERE a.id = $1 AND a.user_id = $2
       FOR UPDATE`,
      [attemptId, actorId],
    );
    const row = result.rows[0];
    if (!row) throw new AttemptNotFoundError();
    return row;
  }

  private async stored(
    client: PoolClient,
    attemptId: string,
  ): Promise<AttemptResult> {
    const result = await client.query<AttemptResult>(
      `SELECT ${RESULT_COLUMNS}
       FROM attempt a JOIN attempt_result r ON r.attempt_id = a.id
       WHERE a.id = $1`,
      [attemptId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Submitted attempt has no result");
    return row;
  }

  private async finalize(
    client: PoolClient,
    actorId: string,
    attempt: AttemptRow,
  ): Promise<AttemptResult> {
    const reason: SubmitReason = pastGrace(attempt) ? "expired" : "student";
    const test = await client.query<{ examId: string; questionCount: number }>(
      `SELECT exam_id AS "examId", question_count AS "questionCount"
       FROM test WHERE id = $1`,
      [attempt.testId],
    );
    const testRow = test.rows[0];
    if (!testRow) throw new Error("Attempt has no test");
    const items = await client.query<ScoringItem>(
      `SELECT i.position, i.question_version_id AS "questionVersionId",
              i.section_code AS "sectionCode", i.marks,
              i.negative_marks AS "negativeMarks",
              k.answer_json->>'correctOptionId' AS "correctOptionId"
       FROM test_item i
       JOIN question_answer_key k ON k.question_version_id = i.question_version_id
       WHERE i.test_id = $1
       ORDER BY i.position`,
      [attempt.testId],
    );
    if (
      items.rows.length !== testRow.questionCount ||
      items.rows.some((item) => typeof item.correctOptionId !== "string")
    ) {
      throw new Error("Answer keys are missing for this test");
    }
    const responses = await client.query<{
      questionVersionId: string;
      selectedOptionId: string | null;
    }>(
      `SELECT question_version_id AS "questionVersionId",
              selected_option_id AS "selectedOptionId"
       FROM attempt_response WHERE attempt_id = $1`,
      [attempt.attemptId],
    );
    const scored = scoreAttempt(
      items.rows,
      new Map(
        responses.rows.map((row) => [
          row.questionVersionId,
          row.selectedOptionId,
        ]),
      ),
    );

    const updated = await client.query<{ submittedAt: Date }>(
      `UPDATE attempt
       SET status = 'submitted', submitted_at = clock_timestamp(),
           submit_reason = $2
       WHERE id = $1
       RETURNING submitted_at AS "submittedAt"`,
      [attempt.attemptId, reason],
    );
    const submittedAt = updated.rows[0]?.submittedAt;
    if (!submittedAt) throw new Error("Attempt update returned no row");
    const taken = timeTakenSeconds(
      attempt.startedAt,
      attempt.deadlineAt,
      submittedAt,
    );
    await client.query(
      `INSERT INTO attempt_result
         (attempt_id, scoring_version, score, max_score, correct_count,
          incorrect_count, skipped_count, accuracy_percent,
          time_taken_seconds, sections_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        attempt.attemptId,
        scored.scoringVersion,
        scored.score,
        scored.maxScore,
        scored.correctCount,
        scored.incorrectCount,
        scored.skippedCount,
        scored.accuracyPercent,
        taken,
        JSON.stringify(scored.sections),
      ],
    );
    await client.query(
      `INSERT INTO attempt_item_score
         (attempt_id, position, question_version_id, selected_option_id,
          outcome, awarded)
       SELECT $1, * FROM unnest($2::int[], $3::uuid[], $4::text[], $5::text[],
                                $6::int[])`,
      [
        attempt.attemptId,
        scored.items.map((item) => item.position),
        scored.items.map((item) => item.questionVersionId),
        scored.items.map((item) => item.selectedOptionId),
        scored.items.map((item) => item.outcome),
        scored.items.map((item) => item.awarded),
      ],
    );
    await recordAudit(client, {
      actorUserId: actorId,
      action: "attempt.submitted",
      resourceType: "attempt",
      resourceId: attempt.attemptId,
      scope: { type: "exam", id: testRow.examId },
      details: {
        testId: attempt.testId,
        reason,
        scoringVersion: scored.scoringVersion,
        score: scored.score,
        maxScore: scored.maxScore,
      },
    });
    return this.stored(client, attempt.attemptId);
  }

  /** Submits and scores once; later calls return the stored result. */
  async submit(
    actorId: string,
    attemptId: string,
  ): Promise<{ result: AttemptResult; replayed: boolean }> {
    return withTransaction(this.pool, async (client) => {
      const attempt = await this.lockAttempt(client, actorId, attemptId);
      if (attempt.status === "submitted") {
        return { result: await this.stored(client, attemptId), replayed: true };
      }
      return {
        result: await this.finalize(client, actorId, attempt),
        replayed: false,
      };
    });
  }

  /**
   * The score. An attempt still open answers `attempt-in-progress`; one past
   * its deadline is submitted now with reason `expired` (placeholder rule).
   */
  async result(actorId: string, attemptId: string): Promise<AttemptResult> {
    return withTransaction(this.pool, async (client) => {
      const attempt = await this.lockAttempt(client, actorId, attemptId);
      if (attempt.status === "submitted") {
        return this.stored(client, attemptId);
      }
      if (!pastGrace(attempt)) {
        throw new AttemptConflictError("attempt-in-progress");
      }
      return this.finalize(client, actorId, attempt);
    });
  }

  /** Answers, keys and outcomes; only after submission (placeholder). */
  async review(actorId: string, attemptId: string): Promise<ReviewItem[]> {
    const attempts = await this.pool.query<{ status: string }>(
      `SELECT status FROM attempt WHERE id = $1 AND user_id = $2`,
      [attemptId, actorId],
    );
    const attempt = attempts.rows[0];
    if (!attempt) throw new AttemptNotFoundError();
    if (attempt.status !== "submitted") {
      throw new AttemptConflictError("attempt-in-progress");
    }
    const items = await this.pool.query<ReviewItem>(
      `SELECT s.position, s.question_version_id AS "questionVersionId",
              i.section_code AS "sectionCode", i.marks,
              i.negative_marks AS "negativeMarks", v.stem,
              v.options_json AS options,
              s.selected_option_id AS "selectedOptionId",
              k.answer_json->>'correctOptionId' AS "correctOptionId",
              s.outcome, s.awarded
       FROM attempt_item_score s
       JOIN attempt a ON a.id = s.attempt_id
       JOIN test_item i ON i.test_id = a.test_id AND i.position = s.position
       JOIN question_version v ON v.id = s.question_version_id
       JOIN question_answer_key k ON k.question_version_id = s.question_version_id
       WHERE s.attempt_id = $1
       ORDER BY s.position`,
      [attemptId],
    );
    return items.rows;
  }
}
