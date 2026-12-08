import type { Pool, PoolClient } from "pg";
import {
  type SingleChoiceAnswerKey,
  type SingleChoiceContent,
  validateSingleChoiceQuestion,
} from "./single-choice";
import {
  QuestionDraftAccessError,
  requireQuestionAuthorAccess,
} from "./question-author-access";

interface DraftContent {
  content: SingleChoiceContent;
  answerKey: SingleChoiceAnswerKey;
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

  private async transaction<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    let discard = true;
    try {
      await client.query("BEGIN");
      discard = false;
      try {
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          discard = true;
          throw new AggregateError(
            [error, rollbackError],
            "Question draft transaction and rollback failed",
            { cause: rollbackError },
          );
        }
        throw error;
      }
    } finally {
      client.release(discard);
    }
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
    return this.transaction(async (client) => {
      await requireQuestionAuthorAccess(client, actorId, examId);
      const question = await client.query<{ id: string }>(
        "INSERT INTO question (exam_id, stable_code) VALUES ($1, $2) RETURNING id",
        [examId, stableCode],
      );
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
      await client.query(
        "INSERT INTO question_answer_key (question_version_id, answer_json) VALUES ($1, $2::jsonb)",
        [row.id, answerKey],
      );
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
    return this.transaction(async (client) => {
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
         SET stem = $1, options_json = $2::jsonb, revision = revision + 1, updated_at = now()
         WHERE id = $3 AND revision = $4 AND status = 'draft' AND type_id = 'single-choice'
         RETURNING question_id, revision`,
        [stem, options, versionId, expectedRevision],
      );
      const row = version.rows[0];
      if (!row) throw new QuestionDraftConflictError();

      const key = await client.query(
        "UPDATE question_answer_key SET answer_json = $1::jsonb WHERE question_version_id = $2",
        [answerKey, versionId],
      );
      if (key.rowCount !== 1) throw new Error("Question answer key is missing");
      return { questionId: row.question_id, versionId, revision: row.revision };
    });
  }
}
