import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Logger,
  NotFoundException,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { ApiError, type ErrorDetail } from "../../platform/api-error";
import type { AppConfig } from "../../platform/config";
import { APP_CONFIG } from "../../platform/platform.module";
import {
  RATE_LIMITER,
  type RateLimiter,
  RateLimiterUnavailableError,
  rateKey,
} from "../../platform/rate-limiter";
import {
  HASH_LIMITER,
  HashCapacityError,
  HashLimiter,
} from "../../platform/hash-limiter";
import { AccessTokenGuard, type ActorRequest } from "./access-token.guard";
import { AccessTokens } from "./access-tokens";
import {
  EmailVerification,
  VerificationUnavailableError,
} from "./email-verification";
import {
  AuthenticationFailedError,
  PasswordAuthentication,
} from "./password-authentication";
import { normalizeDisplayName, normalizeEmail } from "./identity-input";
import { MAX_PASSWORD_BYTES } from "./password";
import { PublicRegistration } from "./public-registration";
import { RefreshRejectedError, Sessions } from "./sessions";

interface ClientRequest {
  ip?: string;
}

interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function validationError(details: ErrorDetail[]): ApiError {
  return new ApiError(
    422,
    "validation-error",
    "The request failed validation.",
    details,
  );
}

/** Rejects anything but a plain object with exactly the allowed keys. */
function readBody(
  body: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw validationError([{ field: "body", issue: "must-be-object" }]);
  }
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw validationError(
      unknown
        .slice(0, 5)
        .map(() => ({ field: "body", issue: "unknown-field" })),
    );
  }
  return body as Record<string, unknown>;
}

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  private readonly config: AppConfig;
  private readonly limiter: RateLimiter;
  private readonly registration: PublicRegistration;
  private readonly verification: EmailVerification;
  private readonly passwords: PasswordAuthentication;
  private readonly tokens: AccessTokens;
  private readonly hashLimiter: HashLimiter;
  private readonly sessions: Sessions;
  private readonly logger = new Logger(AuthController.name);

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(RATE_LIMITER) limiter: RateLimiter,
    registration: PublicRegistration,
    verification: EmailVerification,
    passwords: PasswordAuthentication,
    tokens: AccessTokens,
    @Inject(HASH_LIMITER) hashLimiter: HashLimiter,
    sessions: Sessions,
  ) {
    this.sessions = sessions;
    this.config = config;
    this.limiter = limiter;
    this.registration = registration;
    this.verification = verification;
    this.passwords = passwords;
    this.tokens = tokens;
    this.hashLimiter = hashLimiter;
  }

  /** Runs password-hash work under the concurrency cap; over capacity is a 503. */
  private async hashing<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await this.hashLimiter.run(work);
    } catch (error) {
      if (error instanceof HashCapacityError) {
        throw new ServiceUnavailableException();
      }
      throw error;
    }
  }

  private requireAuthEnabled(): void {
    // Authentication stays off unless AUTH_ENABLED=true, which startup refuses in production.
    if (!this.config.authEnabled) throw new NotFoundException();
  }

  private async limit(
    response: HeaderResponse,
    key: string,
    limit: number,
  ): Promise<void> {
    let decision;
    try {
      decision = await this.limiter.consume(
        key,
        limit,
        this.config.auth.rateLimitWindowSeconds,
      );
    } catch (error) {
      if (error instanceof RateLimiterUnavailableError) {
        // Fail closed: no limit check, no request.
        throw new ServiceUnavailableException();
      }
      throw error;
    }
    if (!decision.allowed) {
      response.setHeader("Retry-After", String(decision.retryAfterSeconds));
      throw new ApiError(
        429,
        "rate-limited",
        "Too many requests. Try again later.",
      );
    }
  }

  @Post("register")
  @HttpCode(202)
  @ApiOperation({
    summary: "Start email-first registration",
    description:
      "Always answers 202 for a well-formed email, whether or not the address is registered. A verification link is emailed to new or still-pending addresses.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["email"],
      additionalProperties: false,
      properties: {
        email: { type: "string", format: "email", maxLength: 254 },
      },
    },
  })
  @ApiAcceptedResponse({ description: "Accepted; check your email" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  @ApiTooManyRequestsResponse({ description: "rate-limited, with Retry-After" })
  @ApiServiceUnavailableResponse({
    description: "Rate limiting unavailable (fails closed)",
  })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async register(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<{ data: { status: "accepted" } }> {
    this.requireAuthEnabled();
    const policy = this.config.auth;
    await this.limit(
      response,
      rateKey("register-ip", request.ip ?? "unknown"),
      policy.registerLimitPerIp,
    );
    const fields = readBody(body, ["email"]);
    let email: string;
    try {
      email = normalizeEmail(fields.email);
    } catch {
      throw validationError([{ field: "email", issue: "invalid" }]);
    }
    await this.limit(
      response,
      rateKey("register-email", email),
      policy.registerLimitPerEmail,
    );
    this.registration.start(email);
    return { data: { status: "accepted" } };
  }

  @Post("verify-email")
  @HttpCode(200)
  @ApiOperation({
    summary: "Confirm an email address and choose name and password",
    description:
      "Consumes a single-use verification token. Activates the account with the student role.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["token", "displayName", "password"],
      additionalProperties: false,
      properties: {
        token: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
        displayName: { type: "string", maxLength: 256 },
        password: { type: "string", minLength: 8, maxLength: 1024 },
      },
    },
  })
  @ApiOkResponse({ description: "Account activated" })
  @ApiBadRequestResponse({
    description: "verification-failed: invalid, used or expired token",
  })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  @ApiTooManyRequestsResponse({ description: "rate-limited, with Retry-After" })
  @ApiServiceUnavailableResponse({
    description: "Rate limiting unavailable (fails closed)",
  })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async verifyEmail(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<{ data: { status: "verified" } }> {
    this.requireAuthEnabled();
    await this.limit(
      response,
      rateKey("verify-ip", request.ip ?? "unknown"),
      this.config.auth.verifyLimitPerIp,
    );
    const fields = readBody(body, ["token", "displayName", "password"]);
    const details: ErrorDetail[] = [];
    if (typeof fields.token !== "string" || !TOKEN_PATTERN.test(fields.token)) {
      details.push({ field: "token", issue: "invalid" });
    }
    try {
      normalizeDisplayName(fields.displayName);
    } catch {
      details.push({ field: "displayName", issue: "invalid" });
    }
    const password = fields.password;
    if (
      typeof password !== "string" ||
      [...password].length < this.config.auth.passwordMinLength ||
      Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
    ) {
      details.push({ field: "password", issue: "length" });
    }
    if (details.length > 0) throw validationError(details);
    try {
      await this.hashing(() =>
        this.verification.verify(fields.token as string, {
          displayName: fields.displayName as string,
          password: password as string,
        }),
      );
    } catch (error) {
      if (error instanceof VerificationUnavailableError) {
        throw new ApiError(
          400,
          "verification-failed",
          "The verification link is invalid or has expired.",
        );
      }
      throw error;
    }
    return { data: { status: "verified" } };
  }

  @Post("login")
  @HttpCode(200)
  @ApiOperation({
    summary: "Sign in with email and password",
    description:
      "Creates a session. Returns an opaque access token (short-lived) and refresh token. Unknown, pending, disabled and wrong-password attempts get the same 401.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["email", "password"],
      additionalProperties: false,
      properties: {
        email: { type: "string", format: "email", maxLength: 254 },
        password: { type: "string", maxLength: 1024 },
      },
    },
  })
  @ApiOkResponse({ description: "Session created" })
  @ApiUnauthorizedResponse({ description: "invalid-credentials" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  @ApiTooManyRequestsResponse({ description: "rate-limited, with Retry-After" })
  @ApiServiceUnavailableResponse({
    description: "Rate limiting unavailable or hashing capacity exceeded",
  })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async login(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<{
    data: {
      accessToken: string;
      accessTokenExpiresAt: string;
      refreshToken: string;
      refreshTokenExpiresAt: string;
      tokenType: "Bearer";
    };
  }> {
    this.requireAuthEnabled();
    const policy = this.config.auth;
    await this.limit(
      response,
      rateKey("login-ip", request.ip ?? "unknown"),
      policy.loginLimitPerIp,
    );
    const fields = readBody(body, ["email", "password"]);
    let email: string;
    try {
      email = normalizeEmail(fields.email);
    } catch {
      throw validationError([{ field: "email", issue: "invalid" }]);
    }
    const password = fields.password;
    if (
      typeof password !== "string" ||
      password.length === 0 ||
      Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
    ) {
      throw validationError([{ field: "password", issue: "invalid" }]);
    }
    await this.limit(
      response,
      rateKey("login-email", email),
      policy.loginLimitPerEmail,
    );
    let session;
    try {
      session = await this.hashing(() =>
        this.passwords.createSession(
          email,
          password,
          policy.sessionTtlSeconds,
          policy.accessTokenTtlSeconds,
        ),
      );
    } catch (error) {
      if (error instanceof AuthenticationFailedError) {
        throw new ApiError(
          401,
          "invalid-credentials",
          "Email or password is incorrect.",
        );
      }
      throw error;
    }
    if (!session.accessToken || !session.accessExpiresAt) {
      throw new Error("Session was created without an access token");
    }
    response.setHeader("Cache-Control", "no-store");
    return {
      data: {
        accessToken: session.accessToken,
        accessTokenExpiresAt: session.accessExpiresAt.toISOString(),
        refreshToken: session.refreshToken,
        refreshTokenExpiresAt: session.expiresAt.toISOString(),
        tokenType: "Bearer",
      },
    };
  }

  @Get("me")
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "The signed-in user's profile and roles" })
  @ApiOkResponse({ description: "Profile" })
  @ApiUnauthorizedResponse({ description: "unauthorized" })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async me(@Req() request: ActorRequest): Promise<{
    data: { id: string; displayName: string; email: string; roles: string[] };
  }> {
    const actor = request.actor;
    const profile = actor ? await this.tokens.profile(actor) : null;
    if (!profile) {
      throw new ApiError(
        401,
        "unauthorized",
        "Authentication is required or has expired.",
      );
    }
    return { data: { ...profile, roles: [...profile.roles] } };
  }

  @Post("refresh")
  @HttpCode(200)
  @ApiOperation({
    summary: "Exchange a refresh token for new tokens",
    description:
      "Rotates the refresh token: the presented token stops working and a new pair is returned. Presenting an already-used token revokes the whole session.",
  })
  @ApiBody({
    schema: {
      type: "object",
      required: ["refreshToken"],
      additionalProperties: false,
      properties: {
        refreshToken: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
      },
    },
  })
  @ApiOkResponse({ description: "New token pair" })
  @ApiUnauthorizedResponse({ description: "invalid-refresh-token" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  @ApiTooManyRequestsResponse({ description: "rate-limited, with Retry-After" })
  @ApiServiceUnavailableResponse({ description: "Rate limiting unavailable" })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async refresh(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<{
    data: {
      accessToken: string;
      accessTokenExpiresAt: string;
      refreshToken: string;
      refreshTokenExpiresAt: string;
      tokenType: "Bearer";
    };
  }> {
    this.requireAuthEnabled();
    await this.limit(
      response,
      rateKey("refresh-ip", request.ip ?? "unknown"),
      this.config.auth.refreshLimitPerIp,
    );
    const fields = readBody(body, ["refreshToken"]);
    if (
      typeof fields.refreshToken !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(fields.refreshToken)
    ) {
      throw validationError([{ field: "refreshToken", issue: "invalid" }]);
    }
    let rotated;
    try {
      rotated = await this.sessions.refresh(
        fields.refreshToken,
        this.config.auth.accessTokenTtlSeconds,
      );
    } catch (error) {
      if (error instanceof RefreshRejectedError) {
        if (error.reuseDetected) {
          this.logger.warn("Refresh token reuse detected; session revoked");
        }
        throw new ApiError(
          401,
          "invalid-refresh-token",
          "The session has expired. Sign in again.",
        );
      }
      throw error;
    }
    response.setHeader("Cache-Control", "no-store");
    return {
      data: {
        accessToken: rotated.accessToken,
        accessTokenExpiresAt: rotated.accessExpiresAt.toISOString(),
        refreshToken: rotated.refreshToken,
        refreshTokenExpiresAt: rotated.expiresAt.toISOString(),
        tokenType: "Bearer",
      },
    };
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Sign out this device (revokes the current session)",
  })
  @ApiUnauthorizedResponse({ description: "unauthorized" })
  @ApiNotFoundResponse({ description: "Authentication is disabled" })
  async logout(@Req() request: ActorRequest): Promise<void> {
    const actor = request.actor;
    if (actor) await this.sessions.revoke(actor.userId, actor.familyId);
  }
}
