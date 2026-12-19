import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import {
  type SingleChoiceAnswerKey,
  type SingleChoiceContent,
  validateSingleChoiceQuestion,
} from "./single-choice";
import {
  QuestionDraftAccessError,
  requireQuestionAuthorAccess,
  requireQuestionPermission,
} from "./question-author-access";

interface DraftContent {
  content: SingleChoiceContent;
  answerKey: SingleChoiceAnswerKey;
  /** Curriculum topic. Omitted: unchanged on update, none on create. Null: none. */
  topicNodeId?: string | null;
}

export interface CreateQuestionDraft extends DraftContent {
  examId: string;
  stableCode: string;
}

export interface QuestionDraftReceipt {
  questionId: string;
  versionId: string;
  revision: number;
}

export interface QuestionDraftView {
  questionId: string;
  examId: string;
  stableCode: string;
  versionId: string;
  version: number;
  revision: number;
  status: string;
  topicNodeId: string | null;
  content: SingleChoiceContent;
  answerKey: SingleChoiceAnswerKey;
  createdAt: Date;
  updatedAt: Date;
}

export interface QuestionDraftSummary {
  questionId: string;
  stableCode: string;
  versionId: string;
  revision: number;
  status: string;
  topicNodeId: string | null;
  stem: string;
  updatedAt: Date;
}

/** The topic is not a topic of the exam's newest published curriculum. */
export class QuestionTopicError extends Error {
  constructor() {
    super("Question topic is not a published topic of this exam");
    this.name = "QuestionTopicError";
  }
}

/** Another question in this exam already uses the stable code. */
export class QuestionCodeTakenError extends Error {
  constructor() {
    super("Question stable code is already used in this exam");
    this.name = "QuestionCodeTakenError";
  }
}

/**
 * Accepts only `topic` nodes of the newest published curriculum of the exam,
 * so drafts are mapped to the taxonomy students actually see.
 */
async function requirePublishedTopic(
  client: PoolClient,
  examId: string,
  topicNodeId: string,
): Promise<void> {
  const result = await client.query(
    `SELECT 1
     FROM exam_node n JOIN exam_version v ON v.id = n.exam_version_id
     WHERE n.id = $1 AND n.node_type = 'topic'
       AND v.exam_id = $2 AND v.status = 'published'
       AND v.version = (
         SELECT max(version) FROM exam_version
         WHERE exam_id = $2 AND status = 'published')`,
    [topicNodeId, examId],
  );
  if (result.rowCount !== 1) throw new QuestionTopicError();
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505" &&
    (error as { constraint?: unknown }).constraint === constraint
  );
}

export class QuestionDraftConflictError extends Error {
  constructor() {
    super("Question draft does not exist or its revision has changed");
    this.name = "QuestionDraftConflictError";
  }
}

export class QuestionDraftRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(
    actorId: string,
    input: CreateQuestionDraft,
  ): Promise<QuestionDraftReceipt> {
    validateSingleChoiceQuestion(input.content, input.answerKey);
    const { examId, stableCode } = input;
    const stem = input.content.stem;
    const options = JSON.stringify(
      input.content.options.map(({ id, text }) => ({ id, text })),
    );
    const answerKey = JSON.stringify({
      correctOptionId: input.answerKey.correctOptionId,
    });
    const topicNodeId = input.topicNodeId ?? null;
    return withTransaction(this.pool, async (client) => {
      await requireQuestionAuthorAccess(client, actorId, examId);
      if (topicNodeId !== null) {
        await requirePublishedTopic(client, examId, topicNodeId);
      }
      const question = await client
        .query<{ id: string }>(
          "INSERT INTO question (exam_id, stable_code) VALUES ($1, $2) RETURNING id",
          [examId, stableCode],
        )
        .catch((error: unknown) => {
          if (isUniqueViolation(error, "question_exam_code_unique")) {
            throw new QuestionCodeTakenError();
          }
          throw error;
        });
      const questionId = question.rows[0]?.id;
      if (!questionId) throw new Error("Question insert returned no ID");

      const version = await client.query<{ id: string; revision: number }>(
        `INSERT INTO question_version
          (question_id, version, type_id, stem, options_json, created_by)
         VALUES ($1, 1, 'single-choice', $2, $3::jsonb, $4)
         RETURNING id, revision`,
        [questionId, stem, options, actorId],
      );
      const row = version.rows[0];
      if (!row) throw new Error("Question version insert returned no ID");
      if (topicNodeId !== null) {
        await client.query(
          "UPDATE question_version SET topic_node_id = $2 WHERE id = $1",
          [row.id, topicNodeId],
        );
      }
      await client.query(
        "INSERT INTO question_answer_key (question_version_id, answer_json) VALUES ($1, $2::jsonb)",
        [row.id, answerKey],
      );
      await recordAudit(client, {
        actorUserId: actorId,
        action: "question.draft.created",
        resourceType: "question_version",
        resourceId: row.id,
        scope: { type: "exam", id: examId },
        details: {
          questionId,
          stableCode,
          revision: row.revision,
          topicNodeId,
        },
      });
      return { questionId, versionId: row.id, revision: row.revision };
    });
  }

  async update(
    actorId: string,
    versionId: string,
    expectedRevision: number,
    draft: DraftContent,
  ): Promise<QuestionDraftReceipt> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw new TypeError("Expected revision must be a positive safe integer");
    }
    validateSingleChoiceQuestion(draft.content, draft.answerKey);
    const stem = draft.content.stem;
    const options = JSON.stringify(
      draft.content.options.map(({ id, text }) => ({ id, text })),
    );
    const answerKey = JSON.stringify({
      correctOptionId: draft.answerKey.correctOptionId,
    });
    return withTransaction(this.pool, async (client) => {
      const target = await client.query<{ exam_id: string }>(
        `SELECT q.exam_id
         FROM question_version v JOIN question q ON q.id = v.question_id
         WHERE v.id = $1 AND v.status = 'draft' AND v.type_id = 'single-choice'`,
        [versionId],
      );
      const examId = target.rows[0]?.exam_id;
      if (!examId) throw new QuestionDraftAccessError();
      await requireQuestionAuthorAccess(client, actorId, examId);
      const lockedTarget = await client.query(
        `SELECT 1
         FROM question_version v JOIN question q ON q.id = v.question_id
         WHERE v.id = $1 AND q.exam_id = $2
           AND v.status = 'draft' AND v.type_id = 'single-choice'
         FOR UPDATE OF v FOR SHARE OF q`,
        [versionId, examId],
      );
      if (lockedTarget.rowCount !== 1) throw new QuestionDraftAccessError();
      const version = await client.query<{
        question_id: string;
        revision: number;
      }>(
        `UPDATE question_version
         SET stem = $1, options_json = $2::jsonb, revision = revision + 1,
             updated_at = now(), updated_by = $5
         WHERE id = $3 AND revision = $4 AND status = 'draft' AND type_id = 'single-choice'
         RETURNING question_id, revision`,
        [stem, options, versionId, expectedRevision, actorId],
      );
      const row = version.rows[0];
      if (!row) throw new QuestionDraftConflictError();

      const key = await client.query(
        "UPDATE question_answer_key SET answer_json = $1::jsonb WHERE question_version_id = $2",
        [answerKey, versionId],
      );
      if (key.rowCount !== 1) throw new Error("Question answer key is missing");
      if (draft.topicNodeId !== undefined) {
        if (draft.topicNodeId !== null) {
          await requirePublishedTopic(client, examId, draft.topicNodeId);
        }
        await client.query(
          "UPDATE question_version SET topic_node_id = $2 WHERE id = $1",
          [versionId, draft.topicNodeId],
        );
      }
      await recordAudit(client, {
        actorUserId: actorId,
        action: "question.draft.updated",
        resourceType: "question_version",
        resourceId: versionId,
        scope: { type: "exam", id: examId },
        details: {
          questionId: row.question_id,
          revision: row.revision,
          ...(draft.topicNodeId === undefined
            ? {}
            : { topicNodeId: draft.topicNodeId }),
        },
      });
      return { questionId: row.question_id, versionId, revision: row.revision };
    });
  }

  /** The draft version ID of a question, or null. Authorization follows. */
  async draftVersionId(questionId: string): Promise<string | null> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT id FROM question_version
       WHERE question_id = $1 AND status = 'draft'
       ORDER BY version DESC LIMIT 1`,
      [questionId],
    );
    return result.rows[0]?.id ?? null;
  }

  /** Reads the newest version with its answer key for its authors, reviewers and publishers. */
  async get(actorId: string, questionId: string): Promise<QuestionDraftView> {
    return withTransaction(this.pool, async (client) => {
      const result = await client.query<{
        questionId: string;
        examId: string;
        stableCode: string;
        versionId: string;
        version: number;
        revision: number;
        status: string;
        topicNodeId: string | null;
        stem: string;
        options: { id: string; text: string }[];
        answer: { correctOptionId: string };
        createdAt: Date;
        updatedAt: Date;
      }>(
        `SELECT q.id AS "questionId", q.exam_id AS "examId",
                q.stable_code AS "stableCode", v.id AS "versionId", v.version,
                v.revision, v.status, v.topic_node_id AS "topicNodeId", v.stem,
                v.options_json AS options, k.answer_json AS answer,
                v.created_at AS "createdAt", v.updated_at AS "updatedAt"
         FROM question q
         JOIN question_version v ON v.question_id = q.id
         JOIN question_answer_key k ON k.question_version_id = v.id
         WHERE q.id = $1
         ORDER BY v.version DESC LIMIT 1`,
        [questionId],
      );
      const row = result.rows[0];
      if (!row) throw new QuestionDraftAccessError();
      // Reviewers and publishers must read what they approve or publish.
      await requireQuestionPermission(client, actorId, row.examId, [
        "question.author",
        "question.review",
        "question.publish",
      ]);
      return {
        questionId: row.questionId,
        examId: row.examId,
        stableCode: row.stableCode,
        versionId: row.versionId,
        version: row.version,
        revision: row.revision,
        status: row.status,
        topicNodeId: row.topicNodeId,
        content: { stem: row.stem, options: row.options },
        answerKey: { correctOptionId: row.answer.correctOptionId },
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
  }

  /** The newest 100 questions of an exam (no answer keys), optionally by topic or status. */
  async list(
    actorId: string,
    examId: string,
    topicNodeId: string | null,
    status: string | null = null,
  ): Promise<QuestionDraftSummary[]> {
    return withTransaction(this.pool, async (client) => {
      await requireQuestionPermission(client, actorId, examId, [
        "question.author",
        "question.review",
        "question.publish",
      ]);
      const result = await client.query<QuestionDraftSummary>(
        `SELECT * FROM (
           SELECT DISTINCT ON (q.id) q.id AS "questionId",
                  q.stable_code AS "stableCode", v.id AS "versionId",
                  v.revision, v.status, v.topic_node_id AS "topicNodeId",
                  v.stem, v.updated_at AS "updatedAt"
           FROM question q JOIN question_version v ON v.question_id = q.id
           WHERE q.exam_id = $1
             AND ($2::uuid IS NULL OR v.topic_node_id = $2::uuid)
           ORDER BY q.id, v.version DESC
         ) latest
         WHERE $3::text IS NULL OR status = $3::text
         ORDER BY "updatedAt" DESC, "questionId"
         LIMIT 100`,
        [examId, topicNodeId, status],
      );
      return result.rows;
    });
  }
}
