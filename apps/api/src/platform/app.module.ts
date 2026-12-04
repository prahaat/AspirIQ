import { Controller, Get, Module } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";

@ApiTags("health")
@Controller("health")
export class HealthController {
  @Get("live")
  @ApiOperation({ summary: "Check that the API process is responsive" })
  @ApiOkResponse({ description: "Process is responding" })
  live(): { data: { status: "ok" } } {
    return { data: { status: "ok" } };
  }
}

@Module({ controllers: [HealthController] })
export class AppModule {}
