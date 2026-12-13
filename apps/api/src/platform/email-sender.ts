import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface VerificationEmail {
  readonly to: string;
  readonly token: string;
}

/** Provider-neutral port for transactional email (docs/api/v1.md §16.2). */
export interface EmailSender {
  sendVerification(message: VerificationEmail): Promise<void>;
}

export const EMAIL_SENDER = Symbol("EMAIL_SENDER");

export class EmailUnavailableError extends Error {
  constructor() {
    super("Email delivery is not configured");
    this.name = "EmailUnavailableError";
  }
}

/** EMAIL_ADAPTER=none: nothing can be delivered. */
export class DisabledEmailSender implements EmailSender {
  sendVerification(): Promise<void> {
    return Promise.reject(new EmailUnavailableError());
  }
}

/**
 * Development only: writes each message as a file in a local mailbox folder
 * (owner-readable only). It never prints tokens to stdout. Config refuses this
 * adapter when NODE_ENV=production.
 */
export class DevMailboxEmailSender implements EmailSender {
  private readonly directory: string;
  private readonly publicWebUrl: string;

  constructor(directory: string, publicWebUrl: string) {
    this.directory = directory;
    this.publicWebUrl = publicWebUrl.replace(/\/+$/, "");
  }

  async sendVerification({ to, token }: VerificationEmail): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const link = `${this.publicWebUrl}/verify-email#token=${token}`;
    const body = [
      `To: ${to}`,
      "Subject: Confirm your AspirIQ email",
      "",
      "Open this link to confirm your email and choose your password:",
      link,
      "",
      `Token (for POST /api/v1/auth/verify-email): ${token}`,
      "",
    ].join("\n");
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}.txt`;
    await writeFile(join(this.directory, name), body, { mode: 0o600 });
  }
}
