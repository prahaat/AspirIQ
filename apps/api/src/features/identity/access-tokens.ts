import type { Pool } from "pg";
import { hashOpaqueToken } from "./password-authentication";

export interface Actor {
  readonly userId: string;
  readonly sessionId: string;
  /** The stable session ID shown to users (token family). */
  readonly familyId: string;
}

export interface Profile {
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
  readonly roles: readonly string[];
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Resolves an opaque bearer token to the acting user (ADR 0006). The token
 * must match an unrevoked, unexpired session of an active, verified user.
 * The actor always comes from the server, never from request input.
 */
export class AccessTokens {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async resolve(token: string): Promise<Actor | null> {
    if (!TOKEN_PATTERN.test(token)) return null;
    const result = await this.pool.query<{
      user_id: string;
      id: string;
      family_id: string;
    }>(
      `SELECT s.id, s.user_id, s.family_id
       FROM auth_session s JOIN app_user u ON u.id = s.user_id
       WHERE s.access_hash = $1
         AND s.access_expires_at > clock_timestamp()
         AND s.expires_at > clock_timestamp()
         AND s.revoked_at IS NULL
         AND u.status = 'active' AND u.email_verified_at IS NOT NULL`,
      [hashOpaqueToken(token)],
    );
    const row = result.rows[0];
    return row
      ? { userId: row.user_id, sessionId: row.id, familyId: row.family_id }
      : null;
  }

  async profile(actor: Actor): Promise<Profile | null> {
    const result = await this.pool.query<{
      id: string;
      display_name: string;
      email: string;
      roles: string[];
    }>(
      `SELECT u.id, u.display_name, i.email,
         COALESCE(array_agg(DISTINCT r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS roles
       FROM app_user u
       JOIN user_identity i ON i.user_id = u.id AND i.provider = 'password'
       LEFT JOIN user_role ur ON ur.user_id = u.id
       LEFT JOIN role r ON r.id = ur.role_id
       WHERE u.id = $1 AND u.status = 'active'
       GROUP BY u.id, u.display_name, i.email`,
      [actor.userId],
    );
    const row = result.rows[0];
    return row
      ? {
          id: row.id,
          displayName: row.display_name,
          email: row.email,
          roles: [...row.roles].sort(),
        }
      : null;
  }
}
