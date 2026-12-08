import type { Pool } from "pg";
import { normalizeEmail } from "./identity-input";
import { MAX_PASSWORD_BYTES, verifyPasswordWithDummy } from "./password";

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

    const current = await this.pool.query(
      `SELECT u.id FROM user_identity i JOIN app_user u ON u.id = i.user_id
       JOIN password_credential pc ON pc.user_id = u.id
       WHERE u.id = $1 AND i.id = $2 AND lower(i.email) = lower($3)
         AND i.provider = 'password' AND i.verified_at IS NOT NULL
         AND u.status = 'active' AND u.email_verified_at IS NOT NULL
         AND pc.password_hash = $4`,
      [
        candidate.user_id,
        candidate.identity_id,
        email,
        candidate.password_hash,
      ],
    );
    if (current.rowCount !== 1) throw new AuthenticationFailedError();
    return candidate.user_id;
  }
}
