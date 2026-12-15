import { Module } from "@nestjs/common";
import { Database } from "../../platform/database";
import { IdentityModule } from "../identity/identity.module";
import { AdminExamsController } from "./admin-exams.controller";
import { ExamCatalog } from "./exam-catalog";
import { ExamsController } from "./exams.controller";

@Module({
  imports: [IdentityModule],
  controllers: [ExamsController, AdminExamsController],
  providers: [
    {
      provide: ExamCatalog,
      useFactory: (db: Database) => new ExamCatalog(db.pool),
      inject: [Database],
    },
  ],
  exports: [ExamCatalog],
})
export class ExamCatalogModule {}
