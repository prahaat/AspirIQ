import { Module } from "@nestjs/common";
import { Database } from "../../platform/database";
import { EmailVerification } from "./email-verification";
import { PasswordAuthentication } from "./password-authentication";
import { Registration } from "./registration";

const poolFactory = <T>(create: (database: Database) => T) => ({
  useFactory: create,
  inject: [Database],
});

@Module({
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
  ],
  exports: [Registration, EmailVerification, PasswordAuthentication],
})
export class IdentityModule {}
