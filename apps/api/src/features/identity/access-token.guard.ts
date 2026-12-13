import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ApiError } from "../../platform/api-error";
import type { AppConfig } from "../../platform/config";
import { APP_CONFIG } from "../../platform/platform.module";
import { type Actor, AccessTokens } from "./access-tokens";

export interface ActorRequest {
  headers: Record<string, string | string[] | undefined>;
  actor?: Actor;
}

interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

/** Requires `Authorization: Bearer <access token>` and sets `request.actor`. */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  private readonly config: AppConfig;
  private readonly tokens: AccessTokens;

  constructor(@Inject(APP_CONFIG) config: AppConfig, tokens: AccessTokens) {
    this.config = config;
    this.tokens = tokens;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.authEnabled) throw new NotFoundException();
    const http = context.switchToHttp();
    const request = http.getRequest<ActorRequest>();
    const header = request.headers.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(value ?? "");
    const actor = match?.[1] ? await this.tokens.resolve(match[1]) : null;
    if (!actor) {
      http
        .getResponse<HeaderResponse>()
        .setHeader("WWW-Authenticate", "Bearer");
      throw new ApiError(
        401,
        "unauthorized",
        "Authentication is required or has expired.",
      );
    }
    request.actor = actor;
    return true;
  }
}
