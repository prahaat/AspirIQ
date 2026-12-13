import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { withTransaction } from "../../platform/transaction";
import { normalizeEmail } from "./identity-input";
import { MAX_PASSWORD_BYTES, verifyPasswordWithDummy } from "./password";

const MAX_SESSION_LIFETIME_SECONDS = 2_592_000;
const MAX_ACCESS_LIFETIME_SECONDS = 3_600;

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "ascii").digest("hex");
}
const CURRENT_ACCOUNT_QUERY = `SELECT u.id FROM user_identity i JOIN app_user u ON u.id = i.user_id
  JOIN password_credential pc ON pc.user_id = u.id
  WHERE u.id = $1 AND i.id = $2 AND lower(i.email) = lower($3)
    AND i.provider = 'password' AND i.verified_at IS NOT NULL
    AND u.status = 'active' AND u.email_verified_at IS NOT NULL
    AND pc.password_hash = $4`;

interface VerifiedCredentials {
  user_id: string;
  identity_id: string;
  password_hash: string;
  email: string;
}

export interface CreatedSession {
  sessionId: string;
  userId: string;
  refreshToken: string;
  expiresAt: Date;
  /** Present when an access lifetime was requested (ADR 0006). */
  accessToken?: string;
  accessExpiresAt?: Date;
}

export class AuthenticationFailedError extends Error {
  constructor() {
    super("Email or password is invalid");
    this.name = "AuthenticationFailedError";
  }
}

export class PasswordAuthentication {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async authenticate(emailAddress: string, password: string): Promise<string> {
    const candidate = await this.verifyCredentials(emailAddress, password);
    const current = await this.pool.query(
      CURRENT_ACCOUNT_QUERY,
      this.candidateParameters(candidate),
    );
    if (current.rowCount !== 1) throw new AuthenticationFailedError();
    return candidate.user_id;
  }

  async createSession(
    emailAddress: string,
    password: string,
    lifetimeSeconds: number,
    accessLifetimeSeconds?: number,
  ): Promise<CreatedSession> {
    if (
      !Number.isSafeInteger(lifetimeSeconds) ||
      lifetimeSeconds < 1 ||
      lifetimeSeconds > MAX_SESSION_LIFETIME_SECONDS
    ) {
      throw new TypeError("Session lifetime must be 1 to 2592000 seconds");
    }
    if (
      accessLifetimeSeconds !== undefined &&
      (!Number.isSafeInteger(accessLifetimeSeconds) ||
        accessLifetimeSeconds < 1 ||
        accessLifetimeSeconds > MAX_ACCESS_LIFETIME_SECONDS ||
        accessLifetimeSeconds > lifetimeSeconds)
    ) {
      throw new TypeError(
        "Access lifetime must be 1 to 3600 seconds and within the session",
      );
    }
    const candidate = await this.verifyCredentials(emailAddress, password);
    return withTransaction(this.pool, async (client) => {
      const current = await client.query(
        `${CURRENT_ACCOUNT_QUERY} FOR SHARE OF u, i, pc`,
        this.candidateParameters(candidate),
      );
      if (current.rowCount !== 1) throw new AuthenticationFailedError();

      const refreshToken = randomBytes(32).toString("base64url");
      const refreshHash = hashOpaqueToken(refreshToken);
      if (accessLifetimeSeconds === undefined) {
        const session = await client.query<{ id: string; expires_at: Date }>(
          `INSERT INTO auth_session (user_id, refresh_hash, family_id, expires_at)
           VALUES ($1, $2, $3, clock_timestamp() + $4 * interval '1 second')
           RETURNING id, expires_at`,
          [candidate.user_id, refreshHash, randomUUID(), lifetimeSeconds],
        );
        const row = session.rows[0];
        if (!row) throw new Error("Session insert returned no row");
        return {
          sessionId: row.id,
          userId: candidate.user_id,
          refreshToken,
          expiresAt: row.expires_at,
        };
      }
      const accessToken = randomBytes(32).toString("base64url");
      const session = await client.query<{
        id: string;
        expires_at: Date;
        access_expires_at: Date;
      }>(
        `INSERT INTO auth_session
           (user_id, refresh_hash, family_id, expires_at, access_hash, access_expires_at)
         VALUES ($1, $2, $3, clock_timestamp() + $4 * interval '1 second',
           $5, clock_timestamp() + $6 * interval '1 second')
         RETURNING id, expires_at, access_expires_at`,
        [
          candidate.user_id,
          refreshHash,
          randomUUID(),
          lifetimeSeconds,
          hashOpaqueToken(accessToken),
          accessLifetimeSeconds,
        ],
      );
      const row = session.rows[0];
      if (!row) throw new Error("Session insert returned no row");
      return {
        sessionId: row.id,
        userId: candidate.user_id,
        refreshToken,
        expiresAt: row.expires_at,
        accessToken,
        accessExpiresAt: row.access_expires_at,
      };
    });
  }

  private candidateParameters(candidate: VerifiedCredentials): string[] {
    return [
      candidate.user_id,
      candidate.identity_id,
      candidate.email,
      candidate.password_hash,
    ];
  }

  private async verifyCredentials(
    emailAddress: string,
    password: string,
  ): Promise<VerifiedCredentials> {
    const email = normalizeEmail(emailAddress);
    if (
      typeof password !== "string" ||
      Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
    ) {
      throw new AuthenticationFailedError();
    }

    const account = await this.pool.query<{
      user_id: string;
      identity_id: string;
      password_hash: string;
    }>(
      `SELECT u.id AS user_id, i.id AS identity_id, pc.password_hash
       FROM user_identity i JOIN app_user u ON u.id = i.user_id
       JOIN password_credential pc ON pc.user_id = u.id
       WHERE lower(i.email) = lower($1) AND i.provider = 'password'
         AND i.verified_at IS NOT NULL AND u.status = 'active'
         AND u.email_verified_at IS NOT NULL`,
      [email],
    );
    const candidate = account.rows[0];
    if (
      !(await verifyPasswordWithDummy(
        password,
        candidate?.password_hash ?? null,
      )) ||
      !candidate
    ) {
      throw new AuthenticationFailedError();
    }

    return { ...candidate, email };
  }
}
