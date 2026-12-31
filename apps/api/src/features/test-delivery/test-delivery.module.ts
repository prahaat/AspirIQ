import { Module } from "@nestjs/common";
import { Database } from "../../platform/database";
import { IdentityModule } from "../identity/identity.module";
import { AdminTestTemplatesController } from "./admin-test-templates.controller";
import { Attempts } from "./attempts";
import { AttemptsController } from "./attempts.controller";
import { Results } from "./results";
import { TestGenerator } from "./test-generation";
import { TestTemplates } from "./test-templates";
import { TestsController } from "./tests.controller";

@Module({
  imports: [IdentityModule],
  controllers: [
    AdminTestTemplatesController,
    TestsController,
    AttemptsController,
  ],
  providers: [
    {
      provide: TestTemplates,
      useFactory: (db: Database) => new TestTemplates(db.pool),
      inject: [Database],
    },
    {
      provide: Attempts,
      useFactory: (db: Database) => new Attempts(db.pool),
      inject: [Database],
    },
    {
      provide: Results,
      useFactory: (db: Database) => new Results(db.pool),
      inject: [Database],
    },
    {
      provide: TestGenerator,
      useFactory: (db: Database) => new TestGenerator(db.pool),
      inject: [Database],
    },
  ],
  exports: [TestTemplates, TestGenerator, Attempts, Results],
})
export class TestDeliveryModule {}
