import type { Pool, PoolClient } from "pg";
import type { ErrorDetail } from "../../platform/api-error";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import {
  checkTemplateSettings,
  type TemplateSection,
  type TemplateSettings,
  totalQuestions,
} from "./template-input";

export type TemplatePermission = "exam.configure" | "exam.publish";

export class TemplateNotFoundError extends Error {
  constructor() {
    super("Test template not found");
    this.name = "TemplateNotFoundError";
  }
}

export type TemplateConflictReason =
  "code-taken" | "draft-exists" | "no-draft" | "exam-not-published";

export class TemplateConflictError extends Error {
  readonly reason: TemplateConflictReason;

  constructor(reason: TemplateConflictReason) {
    super(`Test template conflict: ${reason}`);
    this.name = "TemplateConflictError";
    this.reason = reason;
  }
}

export class TemplateValidationError extends Error {
  readonly issues: readonly ErrorDetail[];

  constructor(issues: readonly ErrorDetail[]) {
    super("Test template is invalid");
    this.name = "TemplateValidationError";
    this.issues = issues;
  }
}

export interface TemplateView extends TemplateSettings {
  id: string;
  examId: string;
  code: string;
  versionId: string;
  version: number;
  status: "draft" | "published";
  questionCount: number;
  publishedAt: Date | null;
  updatedAt: Date;
}

interface VersionRow {
  versionId: string;
  templateId: string;
  examId: string;
  code: string;
  version: number;
  status: "draft" | "published";
  title: string;
  mode: "full" | "subject";
  durationSeconds: number;
  marksCorrect: number;
  marksIncorrect: number;
  sections: TemplateSection[];
  questionCount: number;
  publishedAt: Date | null;
  updatedAt: Date;
}

const VERSION_COLUMNS = `tv.id AS "versionId", t.id AS "templateId",
  t.exam_id AS "examId", t.code, tv.version, tv.status, tv.title, tv.mode,
  tv.duration_seconds AS "durationSeconds", tv.marks_correct AS "marksCorrect",
  tv.marks_incorrect AS "marksIncorrect", tv.sections_json AS sections,
  tv.question_count AS "questionCount", tv.published_at AS "publishedAt",
  tv.updated_at AS "updatedAt"`;

function view(row: VersionRow): TemplateView {
  return {
    id: row.templateId,
    examId: row.examId,
    code: row.code,
    versionId: row.versionId,
    version: row.version,
    status: row.status,
    title: row.title,
    mode: row.mode,
    durationSeconds: row.durationSeconds,
    marksCorrect: row.marksCorrect,
    marksIncorrect: row.marksIncorrect,
    sections: row.sections,
    questionCount: row.questionCount,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

function settingsOf(row: VersionRow): TemplateSettings {
  return {
    title: row.title,
    mode: row.mode,
    durationSeconds: row.durationSeconds,
    marksCorrect: row.marksCorrect,
    marksIncorrect: row.marksIncorrect,
    sections: row.sections,
  };
}

function pgError(error: unknown): { code?: string; constraint?: string } {
  return typeof error === "object" && error !== null
    ? (error as { code?: string; constraint?: string })
    : {};
}

/**
 * Exam-scoped grant check, the same rule as the exam catalog: a global grant
 * or one scoped to this exam counts. Grant rows stay locked until commit.
 */
export async function hasExamPermission(
  client: PoolClient,
  actorId: string,
  permissions: readonly TemplatePermission[],
  examId: string,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1
     FROM app_user u
     JOIN user_role ur ON ur.user_id = u.id
     JOIN role_permission rp ON rp.role_id = ur.role_id
     JOIN permission p ON p.id = rp.permission_id
     WHERE u.id = $1 AND u.status = 'active'
       AND p.code = ANY($2::text[])
       AND (ur.scope_type = 'global'
            OR (ur.scope_type = 'exam' AND ur.scope_id = $3::uuid))
     LIMIT 1
     FOR SHARE OF u, ur, rp, p`,
    [actorId, permissions, examId],
  );
  return result.rowCount === 1;
}

/**
 * Test templates (backlog TS-1). Templates are exam configuration: editing
 * needs `exam.configure`, publishing needs `exam.publish`. Published template
 * versions are immutable (migration 0011); changes go into a new draft.
 */
export class TestTemplates {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async require(
    client: PoolClient,
    actorId: string,
    permissions: readonly TemplatePermission[],
    examId: string,
  ): Promise<void> {
    if (!(await hasExamPermission(client, actorId, permissions, examId))) {
      throw new TemplateNotFoundError();
    }
  }

  private async examOf(client: PoolClient, templateId: string) {
    const result = await client.query<{ examId: string }>(
      `SELECT exam_id AS "examId" FROM test_template WHERE id = $1`,
      [templateId],
    );
    const row = result.rows[0];
    if (!row) throw new TemplateNotFoundError();
    return row.examId;
  }

  private async latest(
    client: PoolClient,
    templateId: string,
    lock: "" | "FOR UPDATE OF tv" = "",
  ): Promise<VersionRow> {
    const result = await client.query<VersionRow>(
      `SELECT ${VERSION_COLUMNS}
       FROM test_template t
       JOIN test_template_version tv ON tv.template_id = t.id
       WHERE t.id = $1
       ORDER BY tv.version DESC
       LIMIT 1 ${lock}`,
      [templateId],
    );
    const row = result.rows[0];
    if (!row) throw new TemplateNotFoundError();
    return row;
  }

  private async audit(
    client: PoolClient,
    actorId: string,
    action: string,
    row: { versionId: string; templateId: string; examId: string },
    details: Record<string, unknown>,
  ): Promise<void> {
    await recordAudit(client, {
      actorUserId: actorId,
      action,
      resourceType: "test_template_version",
      resourceId: row.versionId,
      scope: { type: "exam", id: row.examId },
      details: { templateId: row.templateId, ...details },
    });
  }

  async create(
    actorId: string,
    examId: string,
    code: string,
    settings: TemplateSettings,
  ): Promise<TemplateView> {
    const issues: ErrorDetail[] = [];
    checkTemplateSettings(settings, issues);
    if (issues.length > 0) throw new TemplateValidationError(issues);
    try {
      return await withTransaction(this.pool, async (client) => {
        await this.require(client, actorId, ["exam.configure"], examId);
        const exam = await client.query("SELECT 1 FROM exam WHERE id = $1", [
          examId,
        ]);
        if (exam.rowCount !== 1) throw new TemplateNotFoundError();
        const template = await client.query<{ id: string }>(
          `INSERT INTO test_template (exam_id, code, created_by)
           VALUES ($1, $2, $3) RETURNING id`,
          [examId, code, actorId],
        );
        const templateId = template.rows[0]?.id;
        if (!templateId) throw new Error("Template insert returned no row");
        const version = await client.query<{ id: string }>(
          `INSERT INTO test_template_version
             (template_id, version, title, mode, duration_seconds,
              marks_correct, marks_incorrect, sections_json, question_count,
              updated_by)
           VALUES ($1, 1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
           RETURNING id`,
          [
            templateId,
            settings.title,
            settings.mode,
            settings.durationSeconds,
            settings.marksCorrect,
            settings.marksIncorrect,
            JSON.stringify(settings.sections),
            totalQuestions(settings.sections),
            actorId,
          ],
        );
        const versionId = version.rows[0]?.id;
        if (!versionId) throw new Error("Version insert returned no row");
        await this.audit(
          client,
          actorId,
          "test.template.created",
          { versionId, templateId, examId },
          { code, version: 1 },
        );
        return view(await this.latest(client, templateId));
      });
    } catch (error) {
      const { code: pg, constraint } = pgError(error);
      if (pg === "23505" && constraint === "test_template_code_unique") {
        throw new TemplateConflictError("code-taken");
      }
      throw error;
    }
  }

  async updateDraft(
    actorId: string,
    templateId: string,
    changes: Partial<TemplateSettings>,
  ): Promise<TemplateView> {
    return withTransaction(this.pool, async (client) => {
      const examId = await this.examOf(client, templateId);
      await this.require(client, actorId, ["exam.configure"], examId);
      const row = await this.latest(client, templateId, "FOR UPDATE OF tv");
      if (row.status !== "draft") throw new TemplateConflictError("no-draft");
      const merged: TemplateSettings = { ...settingsOf(row), ...changes };
      const issues: ErrorDetail[] = [];
      checkTemplateSettings(merged, issues);
      if (issues.length > 0) throw new TemplateValidationError(issues);
      await client.query(
        `UPDATE test_template_version
         SET title = $2, mode = $3, duration_seconds = $4, marks_correct = $5,
             marks_incorrect = $6, sections_json = $7::jsonb,
             question_count = $8, updated_by = $9, updated_at = now()
         WHERE id = $1`,
        [
          row.versionId,
          merged.title,
          merged.mode,
          merged.durationSeconds,
          merged.marksCorrect,
          merged.marksIncorrect,
          JSON.stringify(merged.sections),
          totalQuestions(merged.sections),
          actorId,
        ],
      );
      await this.audit(client, actorId, "test.template.updated", row, {
        version: row.version,
        fields: Object.keys(changes).sort(),
      });
      return view(await this.latest(client, templateId));
    });
  }

  /** Starts a new draft version copied from the published one. */
  async createDraft(
    actorId: string,
    templateId: string,
  ): Promise<TemplateView> {
    return withTransaction(this.pool, async (client) => {
      const examId = await this.examOf(client, templateId);
      await this.require(client, actorId, ["exam.configure"], examId);
      const row = await this.latest(client, templateId, "FOR UPDATE OF tv");
      if (row.status === "draft")
        throw new TemplateConflictError("draft-exists");
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO test_template_version
           (template_id, version, title, mode, duration_seconds, marks_correct,
            marks_incorrect, sections_json, question_count, updated_by)
         SELECT template_id, version + 1, title, mode, duration_seconds,
                marks_correct, marks_incorrect, sections_json, question_count, $2
         FROM test_template_version WHERE id = $1
         RETURNING id`,
        [row.versionId, actorId],
      );
      const versionId = inserted.rows[0]?.id;
      if (!versionId) throw new Error("Draft insert returned no row");
      await this.audit(
        client,
        actorId,
        "test.template.drafted",
        { versionId, templateId, examId },
        { version: row.version + 1, from: row.version },
      );
      return view(await this.latest(client, templateId));
    });
  }

  /**
   * Publishes the draft. The exam must have a published curriculum and every
   * section must name a subject in it.
   */
  async publish(actorId: string, templateId: string): Promise<TemplateView> {
    return withTransaction(this.pool, async (client) => {
      const examId = await this.examOf(client, templateId);
      await this.require(client, actorId, ["exam.publish"], examId);
      const row = await this.latest(client, templateId, "FOR UPDATE OF tv");
      if (row.status !== "draft") throw new TemplateConflictError("no-draft");
      const subjects = await client.query<{ code: string }>(
        `SELECT n.code FROM exam_node n
         WHERE n.node_type = 'subject' AND n.exam_version_id = (
           SELECT v.id FROM exam_version v JOIN exam e ON e.id = v.exam_id
           WHERE v.exam_id = $1 AND v.status = 'published'
             AND e.status = 'active'
           ORDER BY v.version DESC LIMIT 1)`,
        [examId],
      );
      if (subjects.rowCount === 0) {
        throw new TemplateConflictError("exam-not-published");
      }
      const known = new Set(subjects.rows.map((subject) => subject.code));
      const issues: ErrorDetail[] = [];
      row.sections.forEach((section, index) => {
        if (!known.has(section.subjectCode)) {
          issues.push({
            field: `sections[${index}].subjectCode`,
            issue: "unknown-subject",
          });
        }
      });
      if (issues.length > 0) throw new TemplateValidationError(issues);
      await client.query(
        `UPDATE test_template_version
         SET status = 'published', published_by = $2, published_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [row.versionId, actorId],
      );
      await this.audit(client, actorId, "test.template.published", row, {
        version: row.version,
        questionCount: row.questionCount,
      });
      return view(await this.latest(client, templateId));
    });
  }

  async get(actorId: string, templateId: string): Promise<TemplateView> {
    return withTransaction(this.pool, async (client) => {
      const examId = await this.examOf(client, templateId);
      await this.require(
        client,
        actorId,
        ["exam.configure", "exam.publish"],
        examId,
      );
      return view(await this.latest(client, templateId));
    });
  }

  /** Newest version of each of an exam's templates, for administrators. */
  async list(actorId: string, examId: string): Promise<TemplateView[]> {
    return withTransaction(this.pool, async (client) => {
      await this.require(
        client,
        actorId,
        ["exam.configure", "exam.publish"],
        examId,
      );
      const result = await client.query<VersionRow>(
        `SELECT DISTINCT ON (t.code) ${VERSION_COLUMNS}
         FROM test_template t
         JOIN test_template_version tv ON tv.template_id = t.id
         WHERE t.exam_id = $1
         ORDER BY t.code, tv.version DESC
         LIMIT 200`,
        [examId],
      );
      return result.rows.map(view);
    });
  }

  /** Newest published version of each template of an active exam. */
  async listPublished(examId: string): Promise<TemplateView[]> {
    const result = await this.pool.query<VersionRow>(
      `SELECT DISTINCT ON (t.code) ${VERSION_COLUMNS}
       FROM test_template t
       JOIN exam e ON e.id = t.exam_id AND e.status = 'active'
       JOIN test_template_version tv
         ON tv.template_id = t.id AND tv.status = 'published'
       WHERE t.exam_id = $1
       ORDER BY t.code, tv.version DESC
       LIMIT 200`,
      [examId],
    );
    return result.rows.map(view);
  }
}
