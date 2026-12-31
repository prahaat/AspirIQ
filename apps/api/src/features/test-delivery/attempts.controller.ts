import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { ApiError, type ErrorDetail } from "../../platform/api-error";
import { isUuid, readBody, validationError } from "../../platform/request-body";
import {
  AccessTokenGuard,
  type ActorRequest,
} from "../identity/access-token.guard";
import {
  AnswerValidationError,
  AttemptConflictError,
  AttemptNotFoundError,
  Attempts,
  type AttemptSummary,
  type ResponseInput,
  type SavedResponse,
} from "./attempts";
import { actorId, notFound } from "./delivery-errors";
import { type AttemptResult, type ReviewItem, Results } from "./results";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;
const OPTION_ID = /^[A-Za-z0-9_-]{1,16}$/;
const MAX_REVISION = 1_000_000;

interface HttpResponse {
  status(code: number): unknown;
  setHeader(name: string, value: string): unknown;
}

const CONFLICT_MESSAGES: Readonly<Record<string, string>> = {
  "attempt-expired": "The time for this attempt is over.",
  "attempt-submitted": "This attempt has been submitted.",
  "attempt-in-progress": "This attempt has not been submitted yet.",
  "revision-conflict":
    "This answer changed since you loaded it. Reload and try again.",
  "idempotency-key-reused":
    "This Idempotency-Key was already used for a different request.",
};

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AttemptNotFoundError) throw notFound();
    if (error instanceof AttemptConflictError) {
      throw new ApiError(
        409,
        error.reason,
        CONFLICT_MESSAGES[error.reason] ?? "The request conflicts.",
        error.currentRevision === undefined
          ? undefined
          : [
              {
                field: "expectedRevision",
                issue: `current-${error.currentRevision}`,
              },
            ],
      );
    }
    if (error instanceof AnswerValidationError) {
      throw validationError([
        { field: "answer.selectedOptionId", issue: "unknown-option" },
      ]);
    }
    throw error;
  }
}

function attemptView(attempt: AttemptSummary) {
  return {
    attemptId: attempt.attemptId,
    testId: attempt.testId,
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverTime: attempt.serverTime.toISOString(),
  };
}

function resultView(result: AttemptResult) {
  return {
    attemptId: result.attemptId,
    testId: result.testId,
    scoringVersion: result.scoringVersion,
    score: result.score,
    maxScore: result.maxScore,
    correctCount: result.correctCount,
    incorrectCount: result.incorrectCount,
    skippedCount: result.skippedCount,
    accuracyPercent: result.accuracyPercent,
    timeTakenSeconds: result.timeTakenSeconds,
    sections: result.sections.map((section) => ({
      sectionCode: section.sectionCode,
      score: section.score,
      maxScore: section.maxScore,
      correctCount: section.correctCount,
      incorrectCount: section.incorrectCount,
      skippedCount: section.skippedCount,
      accuracyPercent: section.accuracyPercent,
    })),
    submittedAt: result.submittedAt.toISOString(),
    submitReason: result.submitReason,
    scoredAt: result.scoredAt.toISOString(),
  };
}

function reviewView(item: ReviewItem) {
  return {
    position: item.position,
    questionVersionId: item.questionVersionId,
    sectionCode: item.sectionCode,
    marks: item.marks,
    negativeMarks: item.negativeMarks,
    stem: item.stem,
    options: item.options.map((option) => ({
      id: option.id,
      text: option.text,
    })),
    selectedOptionId: item.selectedOptionId,
    correctOptionId: item.correctOptionId,
    outcome: item.outcome,
    awarded: item.awarded,
  };
}

function responseView(response: SavedResponse) {
  return {
    questionVersionId: response.questionVersionId,
    answer:
      response.selectedOptionId === null
        ? null
        : { selectedOptionId: response.selectedOptionId },
    markedForReview: response.markedForReview,
    revision: response.revision,
    savedAt: response.savedAt.toISOString(),
  };
}

/** Parses a save body; collects every issue before failing. */
export function readResponse(
  body: unknown,
  issues: ErrorDetail[],
): ResponseInput {
  const fields = readBody(body, [
    "expectedRevision",
    "answer",
    "markedForReview",
  ]);
  const revision = fields.expectedRevision;
  if (
    typeof revision !== "number" ||
    !Number.isInteger(revision) ||
    revision < 0 ||
    revision > MAX_REVISION
  ) {
    issues.push({ field: "expectedRevision", issue: "invalid" });
  }
  let selectedOptionId: string | null = null;
  const answer = fields.answer;
  if (answer !== null) {
    const keys =
      typeof answer === "object" &&
      answer !== undefined &&
      !Array.isArray(answer)
        ? Object.keys(answer)
        : null;
    const option =
      keys !== null && keys.length === 1 && keys[0] === "selectedOptionId"
        ? (answer as { selectedOptionId: unknown }).selectedOptionId
        : undefined;
    if (typeof option !== "string" || !OPTION_ID.test(option)) {
      issues.push({ field: "answer", issue: "invalid" });
    } else selectedOptionId = option;
  }
  if (typeof fields.markedForReview !== "boolean") {
    issues.push({ field: "markedForReview", issue: "invalid" });
  }
  return {
    expectedRevision: revision as number,
    selectedOptionId,
    markedForReview: fields.markedForReview === true,
  };
}

/**
 * Attempts and saved answers (backlog TS-2, docs/api/v1.md §15.2). Owners
 * only; other people's attempts answer 404. Responses are `no-store`.
 */
@ApiTags("tests")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@ApiUnauthorizedResponse({ description: "unauthorized" })
@Controller()
export class AttemptsController {
  private readonly attempts: Attempts;
  private readonly results: Results;

  constructor(attempts: Attempts, results: Results) {
    this.attempts = attempts;
    this.results = results;
  }

  @Post("tests/:testId/attempts")
  @ApiOperation({ summary: "Start your attempt, or resume the existing one" })
  @ApiCreatedResponse({ description: "Attempt started" })
  @ApiOkResponse({ description: "Existing attempt returned" })
  @ApiNotFoundResponse({ description: "Unknown test or not yours" })
  async start(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("testId") testId: string,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    if (!isUuid(testId)) throw notFound();
    const result = await mapped(() => this.attempts.start(actor, testId));
    response.status(result.created ? 201 : 200);
    return { data: attemptView(result.attempt) };
  }

  @Get("attempts/:attemptId")
  @ApiOperation({ summary: "Your attempt with its saved answers" })
  @ApiOkResponse({ description: "Attempt state" })
  @ApiNotFoundResponse({ description: "Unknown attempt or not yours" })
  async get(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("attemptId") attemptId: string,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    if (!isUuid(attemptId)) throw notFound();
    const attempt = await mapped(() => this.attempts.get(actor, attemptId));
    return {
      data: {
        ...attemptView(attempt),
        responses: attempt.responses.map(responseView),
      },
    };
  }

  @Put("attempts/:attemptId/responses/:questionVersionId")
  @ApiOperation({ summary: "Save or replace one answer" })
  @ApiHeader({ name: "Idempotency-Key", required: true })
  @ApiOkResponse({ description: "Saved (or the same retry replayed)" })
  @ApiNotFoundResponse({ description: "Unknown attempt or question" })
  @ApiConflictResponse({
    description: "attempt-expired, revision-conflict or idempotency-key-reused",
  })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async save(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("attemptId") attemptId: string,
    @Param("questionVersionId") questionVersionId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    const issues: ErrorDetail[] = [];
    if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
      issues.push({ field: "Idempotency-Key", issue: "invalid" });
    }
    const input = readResponse(body, issues);
    if (issues.length > 0) throw validationError(issues);
    if (!isUuid(attemptId) || !isUuid(questionVersionId)) throw notFound();
    const result = await mapped(() =>
      this.attempts.save(
        actor,
        attemptId,
        questionVersionId,
        key as string,
        input,
      ),
    );
    return {
      data: { ...responseView(result.response), replayed: result.replayed },
    };
  }

  @Post("attempts/:attemptId/submit")
  @HttpCode(200)
  @ApiOperation({ summary: "Submit and score once; repeats return the result" })
  @ApiOkResponse({ description: "Scored result" })
  @ApiNotFoundResponse({ description: "Unknown attempt or not yours" })
  async submit(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("attemptId") attemptId: string,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    if (!isUuid(attemptId)) throw notFound();
    const submitted = await mapped(() => this.results.submit(actor, attemptId));
    return {
      data: { ...resultView(submitted.result), replayed: submitted.replayed },
    };
  }

  @Get("attempts/:attemptId/result")
  @ApiOperation({ summary: "Your score and breakdown" })
  @ApiOkResponse({ description: "Scored result" })
  @ApiConflictResponse({ description: "attempt-in-progress" })
  @ApiNotFoundResponse({ description: "Unknown attempt or not yours" })
  async result(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("attemptId") attemptId: string,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    if (!isUuid(attemptId)) throw notFound();
    const result = await mapped(() => this.results.result(actor, attemptId));
    return { data: resultView(result) };
  }

  @Get("attempts/:attemptId/review")
  @ApiOperation({ summary: "Your answers with the correct options" })
  @ApiOkResponse({ description: "Per-question review" })
  @ApiConflictResponse({ description: "attempt-in-progress" })
  @ApiNotFoundResponse({ description: "Unknown attempt or not yours" })
  async review(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: HttpResponse,
    @Param("attemptId") attemptId: string,
  ) {
    const actor = actorId(request);
    response.setHeader("Cache-Control", "no-store");
    if (!isUuid(attemptId)) throw notFound();
    const items = await mapped(() => this.results.review(actor, attemptId));
    return { data: { attemptId, items: items.map(reviewView) } };
  }
}
