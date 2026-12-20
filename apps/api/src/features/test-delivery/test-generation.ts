import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import type { TemplateSection } from "./template-input";

/**
 * Selection rule identifier stored on every test. Change it whenever the
 * selection query changes, so old snapshots stay explainable.
 */
export const SELECTION_VERSION = "seeded-md5-v1";

export class TestNotFoundError extends Error {
  constructor() {
    super("Test or template not found");
    this.name = "TestNotFoundError";
  }
}

export class IdempotencyKeyReusedError extends Error {
  constructor() {
    super("Idempotency key was used for another template");
    this.name = "IdempotencyKeyReusedError";
  }
}

export interface Shortfall {
  subjectCode: string;
  needed: number;
  available: number;
}

export class TestShortageError extends Error {
  readonly shortfalls: readonly Shortfall[];

  constructor(shortfalls: readonly Shortfall[]) {
    super("Not enough published questions for this template");
    this.name = "TestShortageError";
    this.shortfalls = shortfalls;
  }
}

export interface TestReceipt {
  testId: string;
  templateId: string;
  templateVersion: number;
  examId: string;
  title: string;
  questionCount: number;
  durationSeconds: number;
  selectionVersion: string;
  generatedAt: Date;
  replayed: boolean;
}

export interface TestItemView {
  position: number;
  questionVersionId: string;
  sectionCode: string;
  marks: number;
  negativeMarks: number;
  type: string;
  stem: string;
  options: Array<{ id: string; text: string }>;
}

export interface TestView extends Omit<TestReceipt, "replayed"> {
  items: TestItemView[];
}

interface PlannedItem {
  position: number;
  questionVersionId: string;
  sectionCode: string;
  marks: number;
  negativeMarks: number;
}

/** Stable hash of what was selected, stored with the test (ADR 0003). */
export function snapshotHash(input: {
  templateVersionId: string;
  examVersionId: string;
  seed: string;
  items: readonly PlannedItem[];
}): string {
  const canonical = JSON.stringify([
    SELECTION_VERSION,
    input.templateVersionId,
    input.examVersionId,
    input.seed,
    input.items.map((item) => [
      item.position,
      item.questionVersionId,
      item.sectionCode,
      item.marks,
      item.negativeMarks,
    ]),
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

const RECEIPT_COLUMNS = `t.id AS "testId", tt.id AS "templateId",
  tv.version AS "templateVersion", t.exam_id AS "examId", tv.title,
  t.question_count AS "questionCount", t.duration_seconds AS "durationSeconds",
  t.selection_version AS "selectionVersion", t.generated_at AS "generatedAt"`;

const RECEIPT_JOINS = `FROM test t
  JOIN test_template_version tv ON tv.id = t.template_version_id
  JOIN test_template tt ON tt.id = tv.template_id`;

interface TemplateRow {
  versionId: string;
  templateId: string;
  version: number;
  examId: string;
  title: string;
  durationSeconds: number;
  marksCorrect: number;
  marksIncorrect: number;
  sections: TemplateSection[];
  examVersionId: string | null;
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "23505" &&
    (error as { constraint?: string }).constraint === constraint
  );
}

/**
 * Generates immutable test snapshots from published templates (backlog TS-1,
 * REQ-003 AC-1/AC-2). Selection is deterministic for a stored seed: questions
 * are ordered by md5(seed || question_version_id). A shortage is reported per
 * section and nothing is stored; questions are never repeated and the
 * template is never relaxed.
 */
export class TestGenerator {
  private readonly pool: Pool;
  private readonly newSeed: () => string;

  constructor(
    pool: Pool,
    newSeed: () => string = () => randomBytes(16).toString("hex"),
  ) {
    this.pool = pool;
    this.newSeed = newSeed;
  }

  private async replay(
    client: PoolClient | Pool,
    actorId: string,
    templateId: string,
    idempotencyKey: string,
  ): Promise<TestReceipt | null> {
    const result = await client.query<Omit<TestReceipt, "replayed">>(
      `SELECT ${RECEIPT_COLUMNS} ${RECEIPT_JOINS}
       WHERE t.user_id = $1 AND t.idempotency_key = $2`,
      [actorId, idempotencyKey],
    );
    const row = result.rows[0];
    if (!row) return null;
    if (row.templateId !== templateId) throw new IdempotencyKeyReusedError();
    return { ...row, replayed: true };
  }

  async generate(
    actorId: string,
    templateId: string,
    idempotencyKey: string | null,
  ): Promise<TestReceipt> {
    try {
      return await withTransaction(this.pool, (client) =>
        this.generateIn(client, actorId, templateId, idempotencyKey),
      );
    } catch (error) {
      // A concurrent retry with the same key won the race: return its test.
      if (
        idempotencyKey !== null &&
        isUniqueViolation(error, "test_idempotency_unique")
      ) {
        const existing = await this.replay(
          this.pool,
          actorId,
          templateId,
          idempotencyKey,
        );
        if (existing) return existing;
      }
      throw error;
    }
  }

  private async generateIn(
    client: PoolClient,
    actorId: string,
    templateId: string,
    idempotencyKey: string | null,
  ): Promise<TestReceipt> {
    const user = await client.query(
      `SELECT 1 FROM app_user WHERE id = $1 AND status = 'active' FOR SHARE`,
      [actorId],
    );
    if (user.rowCount !== 1) throw new TestNotFoundError();
    if (idempotencyKey !== null) {
      const existing = await this.replay(
        client,
        actorId,
        templateId,
        idempotencyKey,
      );
      if (existing) return existing;
    }

    const templates = await client.query<TemplateRow>(
      `SELECT tv.id AS "versionId", t.id AS "templateId", tv.version,
              t.exam_id AS "examId", tv.title,
              tv.duration_seconds AS "durationSeconds",
              tv.marks_correct AS "marksCorrect",
              tv.marks_incorrect AS "marksIncorrect",
              tv.sections_json AS sections,
              (SELECT v.id FROM exam_version v
               WHERE v.exam_id = t.exam_id AND v.status = 'published'
               ORDER BY v.version DESC LIMIT 1) AS "examVersionId"
       FROM test_template t
       JOIN exam e ON e.id = t.exam_id AND e.status = 'active'
       JOIN test_template_version tv
         ON tv.template_id = t.id AND tv.status = 'published'
       WHERE t.id = $1
       ORDER BY tv.version DESC
       LIMIT 1`,
      [templateId],
    );
    const template = templates.rows[0];
    if (!template || template.examVersionId === null) {
      throw new TestNotFoundError();
    }

    const seed = this.newSeed();
    const items: PlannedItem[] = [];
    const shortfalls: Shortfall[] = [];
    for (const section of template.sections) {
      // Topic -> chapter -> subject. Matching the subject by code keeps
      // questions mapped to an older curriculum version eligible. FOR SHARE
      // stops a selected version from being retired before commit.
      const picked = await client.query<{ id: string }>(
        `SELECT v.id
         FROM question_version v
         JOIN question q ON q.id = v.question_id
         JOIN exam_node topic ON topic.id = v.topic_node_id
         JOIN exam_node chapter ON chapter.id = topic.parent_id
         JOIN exam_node subject ON subject.id = chapter.parent_id
         WHERE q.exam_id = $1
           AND v.status = 'published'
           AND v.type_id = 'single-choice'
           AND subject.node_type = 'subject'
           AND subject.code = $2
         ORDER BY md5($3 || v.id::text), v.id
         LIMIT $4
         FOR SHARE OF v`,
        [template.examId, section.subjectCode, seed, section.questionCount],
      );
      if (picked.rows.length < section.questionCount) {
        shortfalls.push({
          subjectCode: section.subjectCode,
          needed: section.questionCount,
          available: picked.rows.length,
        });
        continue;
      }
      for (const row of picked.rows) {
        items.push({
          position: items.length + 1,
          questionVersionId: row.id,
          sectionCode: section.subjectCode,
          marks: template.marksCorrect,
          negativeMarks: template.marksIncorrect,
        });
      }
    }
    if (shortfalls.length > 0) throw new TestShortageError(shortfalls);

    const hash = snapshotHash({
      templateVersionId: template.versionId,
      examVersionId: template.examVersionId,
      seed,
      items,
    });
    const inserted = await client.query<{ id: string; generatedAt: Date }>(
      `INSERT INTO test
         (user_id, exam_id, exam_version_id, template_version_id,
          idempotency_key, selection_version, seed, question_count,
          duration_seconds, snapshot_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, generated_at AS "generatedAt"`,
      [
        actorId,
        template.examId,
        template.examVersionId,
        template.versionId,
        idempotencyKey,
        SELECTION_VERSION,
        seed,
        items.length,
        template.durationSeconds,
        hash,
      ],
    );
    const test = inserted.rows[0];
    if (!test) throw new Error("Test insert returned no row");
    await client.query(
      `INSERT INTO test_item
         (test_id, position, question_version_id, section_code, marks,
          negative_marks)
       SELECT $1, * FROM unnest($2::int[], $3::uuid[], $4::text[], $5::int[],
                                $6::int[])`,
      [
        test.id,
        items.map((item) => item.position),
        items.map((item) => item.questionVersionId),
        items.map((item) => item.sectionCode),
        items.map((item) => item.marks),
        items.map((item) => item.negativeMarks),
      ],
    );
    await recordAudit(client, {
      actorUserId: actorId,
      action: "test.generated",
      resourceType: "test",
      resourceId: test.id,
      scope: { type: "exam", id: template.examId },
      details: {
        templateId: template.templateId,
        templateVersion: template.version,
        questionCount: items.length,
        selectionVersion: SELECTION_VERSION,
      },
    });
    return {
      testId: test.id,
      templateId: template.templateId,
      templateVersion: template.version,
      examId: template.examId,
      title: template.title,
      questionCount: items.length,
      durationSeconds: template.durationSeconds,
      selectionVersion: SELECTION_VERSION,
      generatedAt: test.generatedAt,
      replayed: false,
    };
  }

  /** The owner's test with its questions. Never includes answer keys. */
  async get(actorId: string, testId: string): Promise<TestView> {
    const tests = await this.pool.query<Omit<TestReceipt, "replayed">>(
      `SELECT ${RECEIPT_COLUMNS} ${RECEIPT_JOINS}
       WHERE t.id = $1 AND t.user_id = $2`,
      [testId, actorId],
    );
    const test = tests.rows[0];
    if (!test) throw new TestNotFoundError();
    const items = await this.pool.query<TestItemView>(
      `SELECT i.position, i.question_version_id AS "questionVersionId",
              i.section_code AS "sectionCode", i.marks,
              i.negative_marks AS "negativeMarks", v.type_id AS type, v.stem,
              v.options_json AS options
       FROM test_item i
       JOIN question_version v ON v.id = i.question_version_id
       WHERE i.test_id = $1
       ORDER BY i.position`,
      [testId],
    );
    return { ...test, items: items.rows };
  }
}
