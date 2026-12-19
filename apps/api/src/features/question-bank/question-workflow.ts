import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import {
  QuestionDraftAccessError,
  type QuestionPermission,
  requireQuestionPermission,
} from "./question-author-access";

export type QuestionStatus =
  "draft" | "in_review" | "approved" | "published" | "retired";

export type WorkflowConflict =
  "revision-conflict" | "invalid-status" | "self-review" | "already-published";

export class QuestionWorkflowError extends Error {
  readonly reason: WorkflowConflict;
  readonly status: QuestionStatus | null;

  constructor(reason: WorkflowConflict, status: QuestionStatus | null = null) {
    super(`Question workflow conflict: ${reason}`);
    this.name = "QuestionWorkflowError";
    this.reason = reason;
    this.status = status;
  }
}

export interface WorkflowReceipt {
  questionId: string;
  versionId: string;
  version: number;
  revision: number;
  status: QuestionStatus;
}

export interface ReviewRecord {
  id: string;
  revision: number;
  reviewerId: string;
  decision: "approved" | "rejected";
  reason: string;
  createdAt: Date;
}

interface LockedVersion {
  id: string;
  questionId: string;
  examId: string;
  version: number;
  revision: number;
  status: QuestionStatus;
  createdBy: string;
  updatedBy: string | null;
  submittedBy: string | null;
}

/**
 * Review and publication of question versions (backlog CT-3, REQ-002 AC-4).
 * Each step locks the newest version, checks the exam-scoped permission for
 * that step, validates status and revision, writes, and audits in one
 * transaction. Database triggers enforce the same lifecycle independently.
 */
export class QuestionWorkflow {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async lockLatest(
    client: PoolClient,
    actorId: string,
    questionId: string,
    permission: QuestionPermission,
  ): Promise<LockedVersion> {
    const exam = await client.query<{ examId: string }>(
      `SELECT exam_id AS "examId" FROM question WHERE id = $1`,
      [questionId],
    );
    const examId = exam.rows[0]?.examId;
    if (!examId) throw new QuestionDraftAccessError();
    await requireQuestionPermission(client, actorId, examId, permission);
    const result = await client.query<LockedVersion>(
      `SELECT v.id, v.question_id AS "questionId", q.exam_id AS "examId",
              v.version, v.revision, v.status, v.created_by AS "createdBy",
              v.updated_by AS "updatedBy", v.submitted_by AS "submittedBy"
       FROM question_version v JOIN question q ON q.id = v.question_id
       WHERE v.question_id = $1 AND q.exam_id = $2
       ORDER BY v.version DESC LIMIT 1
       FOR UPDATE OF v FOR SHARE OF q`,
      [questionId, examId],
    );
    const row = result.rows[0];
    if (!row) throw new QuestionDraftAccessError();
    return row;
  }

  private static expect(
    row: LockedVersion,
    status: QuestionStatus,
    revision?: number,
  ): void {
    if (row.status !== status) {
      throw new QuestionWorkflowError("invalid-status", row.status);
    }
    if (revision !== undefined && row.revision !== revision) {
      throw new QuestionWorkflowError("revision-conflict", row.status);
    }
  }

  private async transition(
    client: PoolClient,
    actorId: string,
    row: LockedVersion,
    status: QuestionStatus,
    action: string,
    sql: string,
    details: Record<string, unknown> = {},
  ): Promise<WorkflowReceipt> {
    await client.query(sql, [row.id, actorId]);
    await recordAudit(client, {
      actorUserId: actorId,
      action,
      resourceType: "question_version",
      resourceId: row.id,
      scope: { type: "exam", id: row.examId },
      details: {
        questionId: row.questionId,
        version: row.version,
        revision: row.revision,
        from: row.status,
        to: status,
        ...details,
      },
    });
    return {
      questionId: row.questionId,
      versionId: row.id,
      version: row.version,
      revision: row.revision,
      status,
    };
  }

  /** Author sends the current draft revision for review. */
  async submit(
    actorId: string,
    questionId: string,
    revision: number,
  ): Promise<WorkflowReceipt> {
    return withTransaction(this.pool, async (client) => {
      const row = await this.lockLatest(
        client,
        actorId,
        questionId,
        "question.author",
      );
      QuestionWorkflow.expect(row, "draft", revision);
      return this.transition(
        client,
        actorId,
        row,
        "in_review",
        "question.submitted",
        `UPDATE question_version
         SET status = 'in_review', submitted_by = $2,
             submitted_at = clock_timestamp(), updated_at = now()
         WHERE id = $1`,
      );
    });
  }

  /** Author takes a submitted or approved version back to draft. */
  async withdraw(
    actorId: string,
    questionId: string,
  ): Promise<WorkflowReceipt> {
    return withTransaction(this.pool, async (client) => {
      const row = await this.lockLatest(
        client,
        actorId,
        questionId,
        "question.author",
      );
      if (row.status !== "in_review" && row.status !== "approved") {
        throw new QuestionWorkflowError("invalid-status", row.status);
      }
      return this.transition(
        client,
        actorId,
        row,
        "draft",
        "question.withdrawn",
        `UPDATE question_version
         SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
             updated_at = now()
         WHERE id = $1 AND $2::uuid IS NOT NULL`,
      );
    });
  }

  /**
   * Reviewer approves or rejects the submitted revision. Anyone who wrote,
   * edited or submitted this version may not review it (no self-approval).
   */
  async review(
    actorId: string,
    questionId: string,
    revision: number,
    decision: "approved" | "rejected",
    reason: string,
  ): Promise<WorkflowReceipt & { reviewId: string }> {
    return withTransaction(this.pool, async (client) => {
      const row = await this.lockLatest(
        client,
        actorId,
        questionId,
        "question.review",
      );
      QuestionWorkflow.expect(row, "in_review", revision);
      if ([row.createdBy, row.updatedBy, row.submittedBy].includes(actorId)) {
        throw new QuestionWorkflowError("self-review", row.status);
      }
      const review = await client.query<{ id: string }>(
        `INSERT INTO question_review
           (question_version_id, revision, reviewer_id, decision, reason)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [row.id, row.revision, actorId, decision, reason],
      );
      const reviewId = review.rows[0]?.id;
      if (!reviewId) throw new Error("Review insert returned no ID");
      const next: QuestionStatus =
        decision === "approved" ? "approved" : "draft";
      const receipt = await this.transition(
        client,
        actorId,
        row,
        next,
        decision === "approved" ? "question.approved" : "question.rejected",
        decision === "approved"
          ? `UPDATE question_version SET status = 'approved', updated_at = now()
             WHERE id = $1 AND $2::uuid IS NOT NULL`
          : `UPDATE question_version
             SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
                 updated_at = now()
             WHERE id = $1 AND $2::uuid IS NOT NULL`,
        // The reason may quote content; keep it out of the audit trail.
        { reviewId },
      );
      return { ...receipt, reviewId };
    });
  }

  /** Publisher makes an approved version the live, immutable version. */
  async publish(actorId: string, questionId: string): Promise<WorkflowReceipt> {
    return withTransaction(this.pool, async (client) => {
      const row = await this.lockLatest(
        client,
        actorId,
        questionId,
        "question.publish",
      );
      QuestionWorkflow.expect(row, "approved");
      const live = await client.query(
        `SELECT 1 FROM question_version
         WHERE question_id = $1 AND status = 'published' AND id <> $2`,
        [row.questionId, row.id],
      );
      if (live.rowCount !== 0) {
        throw new QuestionWorkflowError("already-published", row.status);
      }
      return this.transition(
        client,
        actorId,
        row,
        "published",
        "question.published",
        `UPDATE question_version
         SET status = 'published', published_by = $2,
             published_at = clock_timestamp(), updated_at = now()
         WHERE id = $1`,
      );
    });
  }

  /** Publisher withdraws a published version from future tests. */
  async retire(actorId: string, questionId: string): Promise<WorkflowReceipt> {
    return withTransaction(this.pool, async (client) => {
      const row = await this.lockLatest(
        client,
        actorId,
        questionId,
        "question.retire",
      );
      QuestionWorkflow.expect(row, "published");
      return this.transition(
        client,
        actorId,
        row,
        "retired",
        "question.retired",
        `UPDATE question_version
         SET status = 'retired', retired_at = clock_timestamp(), updated_at = now()
         WHERE id = $1 AND $2::uuid IS NOT NULL`,
      );
    });
  }

  /** Review history of the newest version, for authors, reviewers and publishers. */
  async reviews(actorId: string, questionId: string): Promise<ReviewRecord[]> {
    return withTransaction(this.pool, async (client) => {
      const exam = await client.query<{ examId: string }>(
        `SELECT exam_id AS "examId" FROM question WHERE id = $1`,
        [questionId],
      );
      const examId = exam.rows[0]?.examId;
      if (!examId) throw new QuestionDraftAccessError();
      await requireQuestionPermission(client, actorId, examId, [
        "question.author",
        "question.review",
        "question.publish",
      ]);
      const result = await client.query<ReviewRecord>(
        `SELECT r.id, r.revision, r.reviewer_id AS "reviewerId", r.decision,
                r.reason, r.created_at AS "createdAt"
         FROM question_review r
         WHERE r.question_version_id = (
           SELECT id FROM question_version WHERE question_id = $1
           ORDER BY version DESC LIMIT 1)
         ORDER BY r.created_at`,
        [questionId],
      );
      return result.rows;
    });
  }
}
