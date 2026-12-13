import {
  Body,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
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
  EmailVerification,
  VerificationUnavailableError,
} from "./email-verification";
import { normalizeDisplayName, normalizeEmail } from "./identity-input";
import { MAX_PASSWORD_BYTES } from "./password";
import { PublicRegistration } from "./public-registration";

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

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    @Inject(RATE_LIMITER) limiter: RateLimiter,
    registration: PublicRegistration,
    verification: EmailVerification,
  ) {
    this.config = config;
    this.limiter = limiter;
    this.registration = registration;
    this.verification = verification;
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
      await this.verification.verify(fields.token as string, {
        displayName: fields.displayName as string,
        password: password as string,
      });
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
}
