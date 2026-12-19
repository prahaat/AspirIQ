import type { PoolClient } from "pg";

export class QuestionDraftAccessError extends Error {
  constructor() {
    super("Question draft is unavailable or access is denied");
    this.name = "QuestionDraftAccessError";
  }
}

export type QuestionPermission =
  | "question.author"
  | "question.review"
  | "question.publish"
  | "question.retire";

export async function requireQuestionAuthorAccess(
  client: PoolClient,
  actorId: string,
  examId: string,
): Promise<void> {
  await requireQuestionPermission(client, actorId, examId, "question.author");
}

/**
 * Requires an active user with `permission` (or any of a list) granted for this exam. Global
 * grants do not count for question permissions. Locks the grant rows until
 * the transaction ends so a revocation cannot race the write.
 */
export async function requireQuestionPermission(
  client: PoolClient,
  actorId: string,
  examId: string,
  permission: QuestionPermission | readonly QuestionPermission[],
): Promise<void> {
  const permissions = Array.isArray(permission) ? permission : [permission];
  const result = await client.query(
    `SELECT 1
     FROM app_user u
     JOIN user_role ur ON ur.user_id = u.id
     JOIN role_permission rp ON rp.role_id = ur.role_id
     JOIN permission p ON p.id = rp.permission_id
     WHERE u.id = $1 AND u.status = 'active'
       AND ur.scope_type = 'exam' AND ur.scope_id = $2
       AND p.code = ANY($3::text[])
     LIMIT 1
     FOR SHARE OF u, ur, rp, p`,
    [actorId, examId, permissions],
  );
  if (result.rowCount !== 1) throw new QuestionDraftAccessError();
}
