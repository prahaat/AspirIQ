import { Logger } from "@nestjs/common";
import type { AuthPolicy } from "../../platform/config";
import type { EmailSender } from "../../platform/email-sender";
import {
  type EmailVerification,
  VerificationUnavailableError,
} from "./email-verification";
import type { Registration } from "./registration";

export type RegistrationOutcome = "created" | "reissued" | "ignored" | "failed";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  );
}

/**
 * The public registration flow (backlog ID-1). The HTTP response never
 * depends on this outcome, and the controller runs it after replying, so
 * neither content nor timing reveals whether an address already exists.
 *
 * - New address: create a pending account and email a verification link.
 * - Pending address: issue a fresh challenge and email it.
 * - Active address: do nothing. (A "you already have an account" notice is
 *   a follow-up once an email provider is approved.)
 */
export class PublicRegistration {
  private readonly logger = new Logger(PublicRegistration.name);
  private readonly inFlight = new Set<Promise<RegistrationOutcome>>();

  private readonly registration: Registration;
  private readonly verification: EmailVerification;
  private readonly email: EmailSender;
  private readonly policy: AuthPolicy;

  constructor(
    registration: Registration,
    verification: EmailVerification,
    email: EmailSender,
    policy: AuthPolicy,
  ) {
    this.registration = registration;
    this.verification = verification;
    this.email = email;
    this.policy = policy;
  }

  /** Starts processing without waiting; failures are logged by type only. */
  start(emailAddress: string): void {
    const work = this.process(emailAddress).finally(() => {
      this.inFlight.delete(work);
    });
    this.inFlight.add(work);
  }

  /** Resolves when all started work has finished (used by tests and shutdown). */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.inFlight]);
  }

  async process(emailAddress: string): Promise<RegistrationOutcome> {
    const ttl = this.policy.verificationTtlSeconds;
    try {
      let issued: { email: string; token: string };
      let outcome: RegistrationOutcome;
      try {
        issued = await this.registration.createPending(
          { email: emailAddress },
          ttl,
        );
        outcome = "created";
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        try {
          issued = await this.verification.reissue(emailAddress, ttl);
          outcome = "reissued";
        } catch (reissueError) {
          if (reissueError instanceof VerificationUnavailableError) {
            return "ignored";
          }
          throw reissueError;
        }
      }
      await this.email.sendVerification({
        to: issued.email,
        token: issued.token,
      });
      return outcome;
    } catch (error) {
      this.logger.warn(
        `Registration processing failed: ${
          error instanceof Error ? error.constructor.name : "unknown"
        }`,
      );
      return "failed";
    }
  }
}
