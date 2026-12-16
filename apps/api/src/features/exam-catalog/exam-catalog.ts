import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import {
  CatalogValidationError,
  type ExamConfig,
  MAX_NODES_PER_VERSION,
  NODE_TYPES,
  publishIssues,
  validateExamConfig,
} from "./capabilities";

export type CatalogPermission = "exam.configure" | "exam.publish";

/** The exam or version does not exist, or the actor may not see it. */
export class ExamNotFoundError extends Error {
  constructor() {
    super("Exam resource is unavailable or access is denied");
    this.name = "ExamNotFoundError";
  }
}

/** The actor has no global grant for an action that needs one. */
export class ExamForbiddenError extends Error {
  constructor() {
    super("A global exam grant is required");
    this.name = "ExamForbiddenError";
  }
}

export type ConflictReason =
  | "code-taken"
  | "draft-exists"
  | "version-published"
  | "node-code-taken"
  | "node-has-children"
  | "node-limit";

export class ExamConflictError extends Error {
  readonly reason: ConflictReason;

  constructor(reason: ConflictReason) {
    super(`Exam catalog conflict: ${reason}`);
    this.name = "ExamConflictError";
    this.reason = reason;
  }
}

export interface ExamSummary {
  id: string;
  code: string;
  status: string;
  latestVersion: number | null;
  publishedVersion: number | null;
  draftVersion: number | null;
}

export interface CurriculumNode {
  id: string;
  parentId: string | null;
  nodeType: string;
  code: string;
  name: string;
  sortOrder: number;
}

export interface ExamVersionDetail {
  examId: string;
  examCode: string;
  version: number;
  status: string;
  title: string;
  locale: string;
  config: Partial<ExamConfig>;
  publishedAt: Date | null;
  nodes: CurriculumNode[];
}

export interface PublishedExam {
  id: string;
  code: string;
  version: number;
  title: string;
  locale: string;
  config: Partial<ExamConfig>;
  publishedAt: Date;
}

export interface CreateExamInput {
  code: string;
  title: string;
  locale: string;
}

export interface UpdateVersionInput {
  title?: string;
  locale?: string;
  config?: Partial<ExamConfig>;
}

export interface AddNodeInput {
  parentId: string | null;
  nodeType: string;
  code: string;
  name: string;
  sortOrder: number;
}

export interface UpdateNodeInput {
  name?: string;
  sortOrder?: number;
}

function pgCode(error: unknown): { code?: string; constraint?: string } {
  return typeof error === "object" && error !== null
    ? (error as { code?: string; constraint?: string })
    : {};
}

/** Maps constraint and trigger failures to stable conflicts. */
function translate(error: unknown): never {
  const { code, constraint } = pgCode(error);
  if (code === "23505") {
    if (constraint === "exam_code_key")
      throw new ExamConflictError("code-taken");
    if (constraint === "exam_node_code_unique") {
      throw new ExamConflictError("node-code-taken");
    }
    if (
      constraint === "exam_version_one_draft" ||
      constraint === "exam_version_number_unique"
    ) {
      throw new ExamConflictError("draft-exists");
    }
  }
  if (code === "23514" && constraint === undefined) {
    // Raised by the published-version immutability triggers.
    throw new ExamConflictError("version-published");
  }
  throw error;
}

const NODE_COLUMNS = `id, parent_id AS "parentId", node_type AS "nodeType",
  code, name, sort_order AS "sortOrder"`;

/**
 * Exam catalog and curriculum configuration (backlog CT-1). Every admin
 * method takes the actor from authentication and checks an exam permission
 * that is either global or scoped to that exam, inside the same transaction.
 */
export class ExamCatalog {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async allowed(
    client: PoolClient,
    actorId: string,
    permissions: readonly CatalogPermission[],
    examId: string | null,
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

  private async requireExam(
    client: PoolClient,
    actorId: string,
    permissions: readonly CatalogPermission[],
    examId: string,
  ): Promise<void> {
    if (!(await this.allowed(client, actorId, permissions, examId))) {
      throw new ExamNotFoundError();
    }
    const exam = await client.query("SELECT 1 FROM exam WHERE id = $1", [
      examId,
    ]);
    if (exam.rowCount !== 1) throw new ExamNotFoundError();
  }

  /** Locks a draft version for editing; returns its row ID. */
  private async lockDraft(
    client: PoolClient,
    examId: string,
    version: number,
  ): Promise<string> {
    const result = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM exam_version
       WHERE exam_id = $1 AND version = $2 FOR UPDATE`,
      [examId, version],
    );
    const row = result.rows[0];
    if (!row) throw new ExamNotFoundError();
    if (row.status !== "draft")
      throw new ExamConflictError("version-published");
    return row.id;
  }

  async listForAdmin(actorId: string): Promise<ExamSummary[]> {
    const result = await this.pool.query<ExamSummary>(
      `SELECT e.id, e.code, e.status,
         (SELECT max(version) FROM exam_version v WHERE v.exam_id = e.id)
           AS "latestVersion",
         (SELECT max(version) FROM exam_version v
           WHERE v.exam_id = e.id AND v.status = 'published')
           AS "publishedVersion",
         (SELECT version FROM exam_version v
           WHERE v.exam_id = e.id AND v.status = 'draft')
           AS "draftVersion"
       FROM exam e
       WHERE EXISTS (
         SELECT 1
         FROM app_user u
         JOIN user_role ur ON ur.user_id = u.id
         JOIN role_permission rp ON rp.role_id = ur.role_id
         JOIN permission p ON p.id = rp.permission_id
         WHERE u.id = $1 AND u.status = 'active'
           AND p.code IN ('exam.configure', 'exam.publish')
           AND (ur.scope_type = 'global'
                OR (ur.scope_type = 'exam' AND ur.scope_id = e.id)))
       ORDER BY e.code
       LIMIT 500`,
      [actorId],
    );
    return result.rows;
  }

  /** Creates an exam with draft version 1. Needs a global grant. */
  async createExam(
    actorId: string,
    input: CreateExamInput,
  ): Promise<ExamVersionDetail> {
    return withTransaction(this.pool, async (client) => {
      if (!(await this.allowed(client, actorId, ["exam.configure"], null))) {
        throw new ExamForbiddenError();
      }
      const exam = await client
        .query<{ id: string }>(
          "INSERT INTO exam (code) VALUES ($1) RETURNING id",
          [input.code],
        )
        .catch(translate);
      const examId = exam.rows[0]?.id;
      if (!examId) throw new Error("Exam insert returned no ID");
      await client.query(
        `INSERT INTO exam_version (exam_id, version, title, locale)
         VALUES ($1, 1, $2, $3)`,
        [examId, input.title, input.locale],
      );
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.created",
        resourceType: "exam",
        resourceId: examId,
        scope: { type: "exam", id: examId },
        details: { code: input.code, version: 1 },
      });
      return this.detail(client, examId, 1);
    });
  }

  /** Starts the next draft, copying the latest version's settings and tree. */
  async createDraftVersion(
    actorId: string,
    examId: string,
  ): Promise<ExamVersionDetail> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.configure"], examId);
      const latest = await client.query<{
        id: string;
        version: number;
        status: string;
      }>(
        `SELECT id, version, status FROM exam_version
         WHERE exam_id = $1 ORDER BY version DESC LIMIT 1`,
        [examId],
      );
      const source = latest.rows[0];
      if (!source) throw new ExamNotFoundError();
      if (source.status === "draft")
        throw new ExamConflictError("draft-exists");
      const next = source.version + 1;
      const inserted = await client
        .query<{ id: string }>(
          `INSERT INTO exam_version (exam_id, version, title, locale, config_json)
           SELECT exam_id, $2, title, locale, config_json
           FROM exam_version WHERE id = $1
           RETURNING id`,
          [source.id, next],
        )
        .catch(translate);
      const targetId = inserted.rows[0]?.id;
      if (!targetId) throw new Error("Exam version insert returned no ID");
      // Foreign keys are checked at statement end, so children may precede
      // parents in this single insert.
      await client.query(
        `WITH src AS (
           SELECT n.*, gen_random_uuid() AS new_id
           FROM exam_node n WHERE n.exam_version_id = $1
         )
         INSERT INTO exam_node
           (id, exam_version_id, parent_id, node_type, code, name,
            sort_order, metadata_json)
         SELECT s.new_id, $2, p.new_id, s.node_type, s.code, s.name,
                s.sort_order, s.metadata_json
         FROM src s LEFT JOIN src p ON p.id = s.parent_id`,
        [source.id, targetId],
      );
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.version.created",
        resourceType: "exam_version",
        resourceId: targetId,
        scope: { type: "exam", id: examId },
        details: { version: next, copiedFromVersion: source.version },
      });
      return this.detail(client, examId, next);
    });
  }

  async getVersion(
    actorId: string,
    examId: string,
    version: number,
  ): Promise<ExamVersionDetail> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(
        client,
        actorId,
        ["exam.configure", "exam.publish"],
        examId,
      );
      return this.detail(client, examId, version);
    });
  }

  async updateVersion(
    actorId: string,
    examId: string,
    version: number,
    input: UpdateVersionInput,
  ): Promise<ExamVersionDetail> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.configure"], examId);
      const id = await this.lockDraft(client, examId, version);
      await client
        .query(
          `UPDATE exam_version SET
             title = COALESCE($2, title),
             locale = COALESCE($3, locale),
             config_json = COALESCE($4::jsonb, config_json),
             updated_at = now()
           WHERE id = $1`,
          [
            id,
            input.title ?? null,
            input.locale ?? null,
            input.config === undefined ? null : JSON.stringify(input.config),
          ],
        )
        .catch(translate);
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.version.updated",
        resourceType: "exam_version",
        resourceId: id,
        scope: { type: "exam", id: examId },
        details: { version, fields: Object.keys(input).sort() },
      });
      return this.detail(client, examId, version);
    });
  }

  async addNode(
    actorId: string,
    examId: string,
    version: number,
    input: AddNodeInput,
  ): Promise<CurriculumNode> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.configure"], examId);
      const versionId = await this.lockDraft(client, examId, version);
      const count = await client.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM exam_node WHERE exam_version_id = $1",
        [versionId],
      );
      if ((count.rows[0]?.total ?? 0) >= MAX_NODES_PER_VERSION) {
        throw new ExamConflictError("node-limit");
      }
      const expectedParent = NODE_TYPES[input.nodeType] ?? null;
      let parentType: string | null = null;
      if (input.parentId !== null) {
        const parent = await client.query<{ nodeType: string }>(
          `SELECT node_type AS "nodeType" FROM exam_node
           WHERE exam_version_id = $1 AND id = $2`,
          [versionId, input.parentId],
        );
        const row = parent.rows[0];
        if (!row) {
          throw new CatalogValidationError([
            { field: "parentId", issue: "not-found" },
          ]);
        }
        parentType = row.nodeType;
      }
      if (parentType !== expectedParent) {
        throw new CatalogValidationError([
          { field: "parentId", issue: "invalid-parent-type" },
        ]);
      }
      const inserted = await client
        .query<CurriculumNode>(
          `INSERT INTO exam_node
             (exam_version_id, parent_id, node_type, code, name, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING ${NODE_COLUMNS}`,
          [
            versionId,
            input.parentId,
            input.nodeType,
            input.code,
            input.name,
            input.sortOrder,
          ],
        )
        .catch(translate);
      const node = inserted.rows[0];
      if (!node) throw new Error("Exam node insert returned no row");
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.node.created",
        resourceType: "exam_node",
        resourceId: node.id,
        scope: { type: "exam", id: examId },
        details: { version, nodeType: input.nodeType, code: input.code },
      });
      return node;
    });
  }

  async updateNode(
    actorId: string,
    examId: string,
    version: number,
    nodeId: string,
    input: UpdateNodeInput,
  ): Promise<CurriculumNode> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.configure"], examId);
      const versionId = await this.lockDraft(client, examId, version);
      const updated = await client
        .query<CurriculumNode>(
          `UPDATE exam_node SET
             name = COALESCE($3, name),
             sort_order = COALESCE($4, sort_order),
             updated_at = now()
           WHERE exam_version_id = $1 AND id = $2
           RETURNING ${NODE_COLUMNS}`,
          [versionId, nodeId, input.name ?? null, input.sortOrder ?? null],
        )
        .catch(translate);
      const node = updated.rows[0];
      if (!node) throw new ExamNotFoundError();
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.node.updated",
        resourceType: "exam_node",
        resourceId: nodeId,
        scope: { type: "exam", id: examId },
        details: {
          version,
          code: node.code,
          fields: Object.keys(input).sort(),
        },
      });
      return node;
    });
  }

  async deleteNode(
    actorId: string,
    examId: string,
    version: number,
    nodeId: string,
  ): Promise<void> {
    await withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.configure"], examId);
      const versionId = await this.lockDraft(client, examId, version);
      const children = await client.query(
        "SELECT 1 FROM exam_node WHERE exam_version_id = $1 AND parent_id = $2 LIMIT 1",
        [versionId, nodeId],
      );
      if (children.rowCount === 1) {
        throw new ExamConflictError("node-has-children");
      }
      const deleted = await client
        .query("DELETE FROM exam_node WHERE exam_version_id = $1 AND id = $2", [
          versionId,
          nodeId,
        ])
        .catch(translate);
      if (deleted.rowCount !== 1) throw new ExamNotFoundError();
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.node.deleted",
        resourceType: "exam_node",
        resourceId: nodeId,
        scope: { type: "exam", id: examId },
        details: { version },
      });
    });
  }

  /** Publishes a complete draft; the version and its tree become immutable. */
  async publish(
    actorId: string,
    examId: string,
    version: number,
  ): Promise<ExamVersionDetail> {
    return withTransaction(this.pool, async (client) => {
      await this.requireExam(client, actorId, ["exam.publish"], examId);
      const versionId = await this.lockDraft(client, examId, version);
      const current = await client.query<{ config: unknown }>(
        `SELECT config_json AS config FROM exam_version WHERE id = $1`,
        [versionId],
      );
      const config = validateExamConfig(current.rows[0]?.config ?? {});
      const types = await client.query<{ nodeType: string }>(
        `SELECT DISTINCT node_type AS "nodeType" FROM exam_node
         WHERE exam_version_id = $1`,
        [versionId],
      );
      const issues = publishIssues(
        config,
        types.rows.map((row) => row.nodeType),
      );
      if (issues.length > 0) throw new CatalogValidationError(issues);
      await client.query(
        `UPDATE exam_version
         SET status = 'published', published_at = now(), updated_at = now()
         WHERE id = $1`,
        [versionId],
      );
      await client.query(
        `UPDATE exam SET status = 'active', updated_at = now()
         WHERE id = $1 AND status = 'draft'`,
        [examId],
      );
      await recordAudit(client, {
        actorUserId: actorId,
        action: "exam.version.published",
        resourceType: "exam_version",
        resourceId: versionId,
        scope: { type: "exam", id: examId },
        details: { version },
      });
      return this.detail(client, examId, version);
    });
  }

  private async detail(
    client: PoolClient,
    examId: string,
    version: number,
  ): Promise<ExamVersionDetail> {
    const result = await client.query<{
      id: string;
      examCode: string;
      status: string;
      title: string;
      locale: string;
      config: Partial<ExamConfig>;
      publishedAt: Date | null;
    }>(
      `SELECT v.id, e.code AS "examCode", v.status, v.title, v.locale,
              v.config_json AS config, v.published_at AS "publishedAt"
       FROM exam_version v JOIN exam e ON e.id = v.exam_id
       WHERE v.exam_id = $1 AND v.version = $2`,
      [examId, version],
    );
    const row = result.rows[0];
    if (!row) throw new ExamNotFoundError();
    const nodes = await client.query<CurriculumNode>(
      `SELECT ${NODE_COLUMNS} FROM exam_node
       WHERE exam_version_id = $1 ORDER BY sort_order, code`,
      [row.id],
    );
    return {
      examId,
      examCode: row.examCode,
      version,
      status: row.status,
      title: row.title,
      locale: row.locale,
      config: row.config,
      publishedAt: row.publishedAt,
      nodes: nodes.rows,
    };
  }

  /** Active exams with their newest published version. */
  async listPublished(): Promise<PublishedExam[]> {
    const result = await this.pool.query<PublishedExam>(
      `SELECT * FROM (
         SELECT DISTINCT ON (e.id) e.id, e.code, v.version, v.title, v.locale,
                v.config_json AS config, v.published_at AS "publishedAt"
         FROM exam e
         JOIN exam_version v ON v.exam_id = e.id AND v.status = 'published'
         WHERE e.status = 'active'
         ORDER BY e.id, v.version DESC
       ) latest
       ORDER BY code
       LIMIT 200`,
    );
    return result.rows;
  }

  async getPublished(examId: string): Promise<PublishedExam> {
    const result = await this.pool.query<PublishedExam>(
      `SELECT e.id, e.code, v.version, v.title, v.locale,
              v.config_json AS config, v.published_at AS "publishedAt"
       FROM exam e
       JOIN exam_version v ON v.exam_id = e.id AND v.status = 'published'
       WHERE e.id = $1 AND e.status = 'active'
       ORDER BY v.version DESC
       LIMIT 1`,
      [examId],
    );
    const row = result.rows[0];
    if (!row) throw new ExamNotFoundError();
    return row;
  }

  /** The newest published curriculum of an active exam, flat and ordered. */
  async publishedCurriculum(
    examId: string,
  ): Promise<{ exam: PublishedExam; nodes: CurriculumNode[] }> {
    const exam = await this.getPublished(examId);
    const nodes = await this.pool.query<CurriculumNode>(
      `SELECT ${NODE_COLUMNS} FROM exam_node
       WHERE exam_version_id = (
         SELECT id FROM exam_version WHERE exam_id = $1 AND version = $2)
       ORDER BY sort_order, code`,
      [examId, exam.version],
    );
    return { exam, nodes: nodes.rows };
  }
}
