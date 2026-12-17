import { Module } from "@nestjs/common";
import { Database } from "../../platform/database";
import { IdentityModule } from "../identity/identity.module";
import { AdminQuestionsController } from "./admin-questions.controller";
import { QuestionDraftRepository } from "./question-drafts";

@Module({
  imports: [IdentityModule],
  controllers: [AdminQuestionsController],
  providers: [
    {
      provide: QuestionDraftRepository,
      useFactory: (db: Database) => new QuestionDraftRepository(db.pool),
      inject: [Database],
    },
  ],
  exports: [QuestionDraftRepository],
})
export class QuestionBankModule {}
