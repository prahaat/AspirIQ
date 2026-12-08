import type { Pool } from "pg";
import { withTransaction } from "../platform/transaction";
import {
  issueEmailVerification,
  validateVerificationLifetime,
} from "./email-verification";
import { hashPassword } from "./password";

export interface RegistrationInput {
  email: string;
  displayName: string;
  password: string;
}

export interface PendingRegistration {
  userId: string;
  email: string;
  token: string;
}

function containsControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code !== undefined && (code < 32 || code === 127);
  });
}

export class Registration {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async createPending(
    input: RegistrationInput,
    lifetimeSeconds: number,
  ): Promise<PendingRegistration> {
    const email = typeof input?.email === "string" ? input.email.trim() : "";
    if (
      Buffer.byteLength(email, "utf8") > 254 ||
      !/^[^\s@]+@[^\s@]+$/u.test(email) ||
      containsControlCharacters(email)
    ) {
      throw new TypeError("Email must have a bounded address format");
    }
    if (
      typeof input.displayName !== "string" ||
      input.displayName.trim() === "" ||
      Buffer.byteLength(input.displayName.trim(), "utf8") > 256 ||
      containsControlCharacters(input.displayName.trim())
    ) {
      throw new TypeError("Display name must contain 1 to 256 UTF-8 bytes");
    }
    validateVerificationLifetime(lifetimeSeconds);
    const displayName = input.displayName.trim();
    const passwordHash = await hashPassword(input.password);

    return withTransaction(this.pool, async (client) => {
      const user = await client.query<{ id: string }>(
        "INSERT INTO app_user (display_name) VALUES ($1) RETURNING id",
        [displayName],
      );
      const userId = user.rows[0]?.id;
      if (!userId) throw new Error("Pending user insert returned no ID");

      const identity = await client.query<{ id: string }>(
        `INSERT INTO user_identity (user_id, provider, provider_subject, email)
         VALUES ($1, 'password', $2, $2) RETURNING id`,
        [userId, email],
      );
      const identityId = identity.rows[0]?.id;
      if (!identityId)
        throw new Error("Pending identity insert returned no ID");

      await client.query(
        "INSERT INTO password_credential (user_id, password_hash) VALUES ($1, $2)",
        [userId, passwordHash],
      );
      const verification = await issueEmailVerification(
        client,
        userId,
        identityId,
        lifetimeSeconds,
      );
      return { userId, ...verification };
    });
  }
}
