import {
  Controller,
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

@Module({
  controllers: [HealthController],
  providers: [DatabaseReadinessService],
})
export class AppModule {}
