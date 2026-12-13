import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config";
import { Database } from "../../platform/database";
import { EMAIL_SENDER, type EmailSender } from "../../platform/email-sender";
import { APP_CONFIG } from "../../platform/platform.module";
import { AccessTokenGuard } from "./access-token.guard";
import { AccessTokens } from "./access-tokens";
import { AuthController } from "./auth.controller";
import { EmailVerification } from "./email-verification";
import { PasswordAuthentication } from "./password-authentication";
import { PublicRegistration } from "./public-registration";
import { Registration } from "./registration";
import { SessionsController } from "./sessions.controller";
import { Sessions } from "./sessions";

const poolFactory = <T>(create: (database: Database) => T) => ({
  useFactory: create,
  inject: [Database],
});

@Module({
  controllers: [AuthController, SessionsController],
  providers: [
    {
      provide: Registration,
      ...poolFactory((db) => new Registration(db.pool)),
    },
    {
      provide: EmailVerification,
      ...poolFactory((db) => new EmailVerification(db.pool)),
    },
    {
      provide: PasswordAuthentication,
      ...poolFactory((db) => new PasswordAuthentication(db.pool)),
    },
    {
      provide: AccessTokens,
      ...poolFactory((db) => new AccessTokens(db.pool)),
    },
    AccessTokenGuard,
    { provide: Sessions, ...poolFactory((db) => new Sessions(db.pool)) },
    {
      provide: PublicRegistration,
      useFactory: (
        registration: Registration,
        verification: EmailVerification,
        email: EmailSender,
        config: AppConfig,
      ) =>
        new PublicRegistration(registration, verification, email, config.auth),
      inject: [Registration, EmailVerification, EMAIL_SENDER, APP_CONFIG],
    },
  ],
  exports: [
    Registration,
    EmailVerification,
    PasswordAuthentication,
    PublicRegistration,
    AccessTokens,
    AccessTokenGuard,
    Sessions,
  ],
})
export class IdentityModule {}
