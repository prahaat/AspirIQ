import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { recordAudit } from "../../platform/audit";
import { withTransaction } from "../../platform/transaction";
import { normalizeDisplayName, normalizeEmail } from "./identity-input";
import { hashPassword } from "./password";

const TOKEN_BYTES = 32;
const MAX_LIFETIME_SECONDS = 86_400;

export class VerificationUnavailableError extends Error {
  constructor() {
    super("Email verification is unavailable or invalid");
    this.name = "VerificationUnavailableError";
  }
}

function hashToken(token: string): Buffer {
  return createHash("sha256").update(token, "ascii").digest();
}

export function validateVerificationLifetime(lifetimeSeconds: number): void {
  if (
    !Number.isSafeInteger(lifetimeSeconds) ||
    lifetimeSeconds < 1 ||
    lifetimeSeconds > MAX_LIFETIME_SECONDS
  ) {
    throw new TypeError("Verification lifetime must be 1 to 86400 seconds");
  }
}

export async function issueEmailVerification(
  client: PoolClient,
  userId: string,
  identityId: string,
  lifetimeSeconds: number,
): Promise<{ token: string; email: string }> {
  validateVerificationLifetime(lifetimeSeconds);
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const tokenHash = hashToken(token);
  const identity = await client.query<{ email: string }>(
    `SELECT i.email
     FROM user_identity i JOIN app_user u ON u.id = i.user_id
     WHERE i.id = $1 AND u.id = $2 AND u.status = 'pending_verification'
       AND i.provider = 'password' AND i.email IS NOT NULL AND i.verified_at IS NULL
     FOR UPDATE OF i, u`,
    [identityId, userId],
  );
  const row = identity.rows[0];
  if (!row) throw new VerificationUnavailableError();
  await client.query(
    `INSERT INTO email_verification_challenge
       (identity_id, email_snapshot, token_hash, expires_at)
     VALUES ($1, $2, $3, clock_timestamp() + $4 * interval '1 second')`,
    [identityId, row.email, tokenHash, lifetimeSeconds],
  );
  return { token, email: row.email };
}

export class EmailVerification {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async issue(
    userId: string,
    identityId: string,
    lifetimeSeconds: number,
  ): Promise<{ token: string; email: string }> {
    validateVerificationLifetime(lifetimeSeconds);
    return withTransaction(this.pool, (client) =>
      issueEmailVerification(client, userId, identityId, lifetimeSeconds),
    );
  }

  async reissue(
    emailAddress: string,
    lifetimeSeconds: number,
  ): Promise<{ token: string; email: string }> {
    const email = normalizeEmail(emailAddress);
    validateVerificationLifetime(lifetimeSeconds);
    return withTransaction(this.pool, async (client) => {
      const identity = await client.query<{ id: string; user_id: string }>(
        `SELECT i.id, i.user_id
         FROM user_identity i JOIN app_user u ON u.id = i.user_id
         WHERE lower(i.email) = lower($1) AND i.provider = 'password'
           AND i.verified_at IS NULL AND u.status = 'pending_verification'
         FOR UPDATE OF i, u`,
        [email],
      );
      const row = identity.rows[0];
      if (!row) throw new VerificationUnavailableError();
      return issueEmailVerification(
        client,
        row.user_id,
        row.id,
        lifetimeSeconds,
      );
    });
  }

  async verify(
    token: string,
    details: { displayName: string; password: string },
  ): Promise<void> {
    if (
      typeof token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      Buffer.from(token, "base64url").toString("base64url") !== token
    ) {
      throw new VerificationUnavailableError();
    }
    const tokenHash = hashToken(token);
    const displayName = normalizeDisplayName(details?.displayName);
    const available = await this.pool.query(
      `SELECT 1 FROM email_verification_challenge c
       JOIN user_identity i ON i.id = c.identity_id
       JOIN app_user u ON u.id = i.user_id
       WHERE c.token_hash = $1 AND c.consumed_at IS NULL
         AND c.expires_at > clock_timestamp() AND i.provider = 'password'
         AND i.email = c.email_snapshot AND i.verified_at IS NULL
         AND u.status = 'pending_verification'`,
      [tokenHash],
    );
    if (available.rowCount !== 1) throw new VerificationUnavailableError();
    const passwordHash = await hashPassword(details.password);
    await withTransaction(this.pool, async (client) => {
      const challenge = await client.query<{
        id: string;
        identity_id: string;
        user_id: string;
        email_snapshot: string;
      }>(
        `SELECT c.id, c.identity_id, i.user_id, c.email_snapshot
         FROM email_verification_challenge c
         JOIN user_identity i ON i.id = c.identity_id
         JOIN app_user u ON u.id = i.user_id
         WHERE c.token_hash = $1
         FOR UPDATE OF c, i, u`,
        [tokenHash],
      );
      const row = challenge.rows[0];
      if (!row) throw new VerificationUnavailableError();

      const consumed = await client.query(
        `UPDATE email_verification_challenge SET consumed_at = clock_timestamp()
         WHERE id = $1 AND consumed_at IS NULL AND expires_at > clock_timestamp()
         RETURNING id`,
        [row.id],
      );
      if (consumed.rowCount !== 1) throw new VerificationUnavailableError();

      const identity = await client.query(
        `UPDATE user_identity SET verified_at = clock_timestamp()
         WHERE id = $1 AND user_id = $2 AND provider = 'password'
           AND email = $3 AND verified_at IS NULL
         RETURNING id`,
        [row.identity_id, row.user_id, row.email_snapshot],
      );
      if (identity.rowCount !== 1) throw new VerificationUnavailableError();

      const user = await client.query(
        `UPDATE app_user SET status = 'active', display_name = $2,
          email_verified_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE id = $1 AND status = 'pending_verification'
         RETURNING id`,
        [row.user_id, displayName],
      );
      if (user.rowCount !== 1) throw new VerificationUnavailableError();

      const role = await client.query<{ id: string }>(
        "SELECT id FROM role WHERE code = 'student' FOR SHARE",
      );
      const roleId = role.rows[0]?.id;
      if (!roleId) throw new Error("Student role is not provisioned");
      const existingRoles = await client.query<{
        role_id: string;
        scope_type: string;
        scope_id: string | null;
      }>(
        "SELECT role_id, scope_type, scope_id FROM user_role WHERE user_id = $1 FOR UPDATE",
        [row.user_id],
      );
      if (
        existingRoles.rows.some(
          (assignment) =>
            assignment.role_id !== roleId ||
            assignment.scope_type !== "global" ||
            assignment.scope_id !== null,
        )
      ) {
        throw new Error("Pending account has unapproved role assignments");
      }
      await client.query(
        `INSERT INTO password_credential (user_id, password_hash)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash,
           updated_at = clock_timestamp()`,
        [row.user_id, passwordHash],
      );
      const granted = await client.query(
        `INSERT INTO user_role (user_id, role_id, scope_type)
         VALUES ($1, $2, 'global') ON CONFLICT DO NOTHING`,
        [row.user_id, roleId],
      );
      // The account holder verified their own address; the system grants the
      // default role, so the actor is the user themself.
      if (granted.rowCount === 1) {
        await recordAudit(client, {
          actorUserId: row.user_id,
          action: "user.role.granted",
          resourceType: "app_user",
          resourceId: row.user_id,
          details: { role: "student", reason: "email-verified" },
        });
      }
    });
  }
}
