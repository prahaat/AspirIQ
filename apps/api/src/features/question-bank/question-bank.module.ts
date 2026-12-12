import { Module } from "@nestjs/common";
import { Database } from "../../platform/database";
import { QuestionDraftRepository } from "./question-drafts";

@Module({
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
