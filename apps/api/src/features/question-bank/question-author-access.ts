import type { PoolClient } from "pg";

export class QuestionDraftAccessError extends Error {
  constructor() {
    super("Question draft is unavailable or access is denied");
    this.name = "QuestionDraftAccessError";
  }
}

export async function requireQuestionAuthorAccess(
  client: PoolClient,
  actorId: string,
  examId: string,
): Promise<void> {
  const result = await client.query(
    `SELECT 1
     FROM app_user u
     JOIN user_role ur ON ur.user_id = u.id
     JOIN role_permission rp ON rp.role_id = ur.role_id
     JOIN permission p ON p.id = rp.permission_id
     WHERE u.id = $1 AND u.status = 'active'
       AND ur.scope_type = 'exam' AND ur.scope_id = $2
       AND p.code = 'question.author'
     LIMIT 1
     FOR SHARE OF u, ur, rp, p`,
    [actorId, examId],
  );
  if (result.rowCount !== 1) throw new QuestionDraftAccessError();
}
