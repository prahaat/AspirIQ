import type { Pool } from "pg";
import { withTransaction } from "../../platform/transaction";
import {
  issueEmailVerification,
  validateVerificationLifetime,
} from "./email-verification";
import { normalizeEmail } from "./identity-input";

export interface RegistrationInput {
  email: string;
}

export interface PendingRegistration {
  userId: string;
  email: string;
  token: string;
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
    if (
      typeof input !== "object" ||
      input === null ||
      Object.hasOwn(input, "password") ||
      Object.hasOwn(input, "displayName")
    ) {
      throw new TypeError("Registration accepts an email only");
    }
    const email = normalizeEmail(input.email);
    validateVerificationLifetime(lifetimeSeconds);

    return withTransaction(this.pool, async (client) => {
      const user = await client.query<{ id: string }>(
        "INSERT INTO app_user (display_name) VALUES ('Pending verification') RETURNING id",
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
