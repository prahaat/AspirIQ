import {
  Controller,
  type DynamicModule,
  Get,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { DatabaseReadinessService } from "./database-readiness.service";
import { PlatformModule, type PlatformOverrides } from "./platform.module";
import { ExamCatalogModule } from "../features/exam-catalog/exam-catalog.module";
import { IdentityModule } from "../features/identity/identity.module";
import { QuestionBankModule } from "../features/question-bank/question-bank.module";
import { TestDeliveryModule } from "../features/test-delivery/test-delivery.module";

@ApiTags("health")
@Controller("health")
export class HealthController {
  private readonly databaseReadiness: DatabaseReadinessService;

  constructor(databaseReadiness: DatabaseReadinessService) {
    this.databaseReadiness = databaseReadiness;
  }

  @Get("live")
  @ApiOperation({ summary: "Check that the API process is responsive" })
  @ApiOkResponse({ description: "Process is responding" })
  live(): { data: { status: "ok" } } {
    return { data: { status: "ok" } };
  }

  @Get("ready")
  @ApiOperation({ summary: "Check that PostgreSQL is reachable" })
  @ApiOkResponse({ description: "PostgreSQL is responding" })
  @ApiServiceUnavailableResponse({ description: "PostgreSQL is unavailable" })
  async ready(): Promise<{ data: { status: "ok" } }> {
    if (!(await this.databaseReadiness.isReady())) {
      throw new ServiceUnavailableException("PostgreSQL is not ready");
    }
    return { data: { status: "ok" } };
  }
}

/**
 * Composition root: the platform module owns config and the shared pool;
 * feature modules register their services against it.
 */
@Module({
  controllers: [HealthController],
  providers: [DatabaseReadinessService],
})
export class AppModule {
  static forRoot(overrides: PlatformOverrides = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PlatformModule.forRoot(overrides),
        IdentityModule,
        ExamCatalogModule,
        QuestionBankModule,
        TestDeliveryModule,
      ],
    };
  }
}
