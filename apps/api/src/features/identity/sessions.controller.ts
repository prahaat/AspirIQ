import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { ApiError } from "../../platform/api-error";
import { AccessTokenGuard, type ActorRequest } from "./access-token.guard";
import { Sessions } from "./sessions";

function requireActor(request: ActorRequest) {
  if (!request.actor) {
    throw new ApiError(
      401,
      "unauthorized",
      "Authentication is required or has expired.",
    );
  }
  return request.actor;
}

/** The signed-in user's own device sessions (docs/api/v1.md §15.2). */
@ApiTags("me")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@Controller("me/sessions")
export class SessionsController {
  private readonly sessions: Sessions;

  constructor(sessions: Sessions) {
    this.sessions = sessions;
  }

  @Get()
  @ApiOperation({ summary: "List my active sessions" })
  @ApiOkResponse({ description: "Sessions, newest first" })
  @ApiUnauthorizedResponse({ description: "unauthorized" })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async list(@Req() request: ActorRequest): Promise<{
    data: Array<{
      id: string;
      createdAt: string;
      lastUsedAt: string | null;
      expiresAt: string;
      current: boolean;
    }>;
  }> {
    const actor = requireActor(request);
    const sessions = await this.sessions.list(actor.userId, actor.familyId);
    return {
      data: sessions.map((session) => ({
        id: session.id,
        createdAt: session.createdAt.toISOString(),
        lastUsedAt: session.lastUsedAt?.toISOString() ?? null,
        expiresAt: session.expiresAt.toISOString(),
        current: session.current,
      })),
    };
  }

  @Delete(":sessionId")
  @HttpCode(204)
  @ApiOperation({ summary: "Revoke one of my sessions" })
  @ApiNoContentResponse({ description: "Revoked" })
  @ApiUnauthorizedResponse({ description: "unauthorized" })
  @ApiNotFoundResponse({
    description:
      "No such active session for this user (others' sessions look the same)",
  })
  async revoke(
    @Req() request: ActorRequest,
    @Param("sessionId") sessionId: string,
  ): Promise<void> {
    const actor = requireActor(request);
    if (!(await this.sessions.revoke(actor.userId, sessionId))) {
      throw new ApiError(
        404,
        "not-found",
        "The requested resource was not found.",
      );
    }
  }
}
