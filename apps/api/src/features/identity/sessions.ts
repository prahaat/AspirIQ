import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { withTransaction } from "../../platform/transaction";
import { hashOpaqueToken } from "./password-authentication";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class RefreshRejectedError extends Error {
  /** True when a revoked token was presented again and its family was revoked. */
  readonly reuseDetected: boolean;

  constructor(reuseDetected = false) {
    super("Refresh token is invalid");
    this.name = "RefreshRejectedError";
    this.reuseDetected = reuseDetected;
  }
}

export interface RotatedSession {
  sessionId: string;
  familyId: string;
  userId: string;
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  expiresAt: Date;
}

export interface SessionSummary {
  id: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
  current: boolean;
}

/**
 * Session lifecycle (backlog ID-3). A "session" seen by the user is a token
 * family: every refresh revokes the presented row and inserts a new row in
 * the same family with the same absolute expiry. Presenting a revoked refresh
 * token again revokes the whole family (replay detection, docs/api/v1.md §16.3).
 */
export class Sessions {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async refresh(
    refreshToken: string,
    accessLifetimeSeconds: number,
  ): Promise<RotatedSession> {
    if (typeof refreshToken !== "string" || !TOKEN_PATTERN.test(refreshToken)) {
      throw new RefreshRejectedError();
    }
    const outcome = await withTransaction(this.pool, async (client) => {
      const found = await client.query<{
        id: string;
        user_id: string;
        family_id: string;
        expires_at: Date;
        revoked: boolean;
        expired: boolean;
        user_active: boolean;
      }>(
        `SELECT s.id, s.user_id, s.family_id, s.expires_at,
           s.revoked_at IS NOT NULL AS revoked,
           s.expires_at <= clock_timestamp() AS expired,
           (u.status = 'active' AND u.email_verified_at IS NOT NULL) AS user_active
         FROM auth_session s JOIN app_user u ON u.id = s.user_id
         WHERE s.refresh_hash = $1
         FOR UPDATE OF s`,
        [hashOpaqueToken(refreshToken)],
      );
      const row = found.rows[0];
      if (!row) return { rejected: new RefreshRejectedError() };
      if (row.revoked) {
        await client.query(
          `UPDATE auth_session SET revoked_at = clock_timestamp()
           WHERE family_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
          [row.family_id, row.user_id],
        );
        // Commit the family revocation, then reject.
        return { rejected: new RefreshRejectedError(true) };
      }
      if (row.expired || !row.user_active) {
        return { rejected: new RefreshRejectedError() };
      }
      await client.query(
        `UPDATE auth_session
         SET revoked_at = clock_timestamp(), last_used_at = clock_timestamp()
         WHERE id = $1`,
        [row.id],
      );
      const nextRefresh = randomBytes(32).toString("base64url");
      const nextAccess = randomBytes(32).toString("base64url");
      const inserted = await client.query<{
        id: string;
        access_expires_at: Date;
      }>(
        `INSERT INTO auth_session
           (user_id, refresh_hash, family_id, expires_at, access_hash,
            access_expires_at, last_used_at)
         VALUES ($1, $2, $3, $4, $5,
           LEAST(clock_timestamp() + $6 * interval '1 second', $4),
           clock_timestamp())
         RETURNING id, access_expires_at`,
        [
          row.user_id,
          hashOpaqueToken(nextRefresh),
          row.family_id,
          row.expires_at,
          hashOpaqueToken(nextAccess),
          accessLifetimeSeconds,
        ],
      );
      const next = inserted.rows[0];
      if (!next) throw new Error("Session rotation returned no row");
      return {
        rotated: {
          sessionId: next.id,
          familyId: row.family_id,
          userId: row.user_id,
          accessToken: nextAccess,
          accessExpiresAt: next.access_expires_at,
          refreshToken: nextRefresh,
          expiresAt: row.expires_at,
        },
      };
    });
    if ("rejected" in outcome) throw outcome.rejected;
    return outcome.rotated;
  }

  /** Revokes every live row of one of the user's sessions. False if none matched. */
  async revoke(userId: string, familyId: string): Promise<boolean> {
    if (!UUID_PATTERN.test(familyId)) return false;
    const result = await this.pool.query(
      `UPDATE auth_session SET revoked_at = clock_timestamp()
       WHERE user_id = $1 AND family_id = $2 AND revoked_at IS NULL
         AND expires_at > clock_timestamp()`,
      [userId, familyId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** The user's live sessions, newest first. `id` is the stable family ID. */
  async list(
    userId: string,
    currentFamilyId: string,
  ): Promise<SessionSummary[]> {
    const result = await this.pool.query<{
      family_id: string;
      started_at: Date;
      last_used_at: Date | null;
      expires_at: Date;
    }>(
      `SELECT live.family_id, first.started_at, live.last_used_at, live.expires_at
       FROM auth_session live
       JOIN LATERAL (
         SELECT min(created_at) AS started_at FROM auth_session f
         WHERE f.family_id = live.family_id AND f.user_id = live.user_id
       ) first ON true
       WHERE live.user_id = $1 AND live.revoked_at IS NULL
         AND live.expires_at > clock_timestamp()
       ORDER BY first.started_at DESC`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: row.family_id,
      createdAt: row.started_at,
      lastUsedAt: row.last_used_at,
      expiresAt: row.expires_at,
      current: row.family_id === currentFamilyId,
    }));
  }
}
