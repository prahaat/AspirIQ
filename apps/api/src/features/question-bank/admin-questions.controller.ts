import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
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
import { QuestionDraftAccessError } from "./question-author-access";
import {
  QuestionCodeTakenError,
  QuestionDraftConflictError,
  QuestionDraftRepository,
  type QuestionDraftSummary,
  type QuestionDraftView,
  QuestionTopicError,
} from "./question-drafts";
import type {
  SingleChoiceAnswerKey,
  SingleChoiceContent,
} from "./single-choice";
import { validateSingleChoiceQuestion } from "./single-choice";

export const STABLE_CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const OPTION_ID = /^[A-Za-z0-9_-]{1,16}$/;
export const MAX_STEM_CHARS = 10000;
export const MAX_OPTION_CHARS = 2000;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 10;

function hasControlCharacters(value: string, allowNewlines: boolean): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    if (allowNewlines && (code === 10 || code === 13 || code === 9)) {
      return false;
    }
    return code < 32 || code === 127;
  });
}

function notFound(): ApiError {
  return new ApiError(
    404,
    "not-found",
    "The requested resource was not found.",
  );
}

function actorId(request: ActorRequest): string {
  if (!request.actor) {
    throw new ApiError(
      401,
      "unauthorized",
      "Authentication is required or has expired.",
    );
  }
  return request.actor.userId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(
  value: unknown,
  max: number,
  field: string,
  issues: ErrorDetail[],
  allowNewlines = true,
): string {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    [...value].length > max ||
    hasControlCharacters(value, allowNewlines)
  ) {
    issues.push({ field, issue: "invalid" });
    return "";
  }
  return value;
}

/**
 * Strictly parses `content` and `answerKey` with size bounds, then runs the
 * single-choice capability's own validation.
 */
export function readDraft(
  fields: Record<string, unknown>,
  issues: ErrorDetail[],
): { content: SingleChoiceContent; answerKey: SingleChoiceAnswerKey } {
  const content = fields.content;
  const answerKey = fields.answerKey;
  let stem = "";
  const options: { id: string; text: string }[] = [];
  if (
    !isRecord(content) ||
    Object.keys(content).some((key) => key !== "stem" && key !== "options")
  ) {
    issues.push({ field: "content", issue: "invalid" });
  } else {
    stem = text(content.stem, MAX_STEM_CHARS, "content.stem", issues);
    if (
      !Array.isArray(content.options) ||
      content.options.length < MIN_OPTIONS ||
      content.options.length > MAX_OPTIONS
    ) {
      issues.push({ field: "content.options", issue: "invalid" });
    } else {
      content.options.forEach((option: unknown, index) => {
        const field = `content.options[${index}]`;
        if (
          !isRecord(option) ||
          Object.keys(option).some((key) => key !== "id" && key !== "text") ||
          typeof option.id !== "string" ||
          !OPTION_ID.test(option.id)
        ) {
          issues.push({ field, issue: "invalid" });
          return;
        }
        options.push({
          id: option.id,
          text: text(option.text, MAX_OPTION_CHARS, `${field}.text`, issues),
        });
      });
    }
  }
  let correctOptionId = "";
  if (
    !isRecord(answerKey) ||
    Object.keys(answerKey).length !== 1 ||
    typeof answerKey.correctOptionId !== "string"
  ) {
    issues.push({ field: "answerKey", issue: "invalid" });
  } else {
    correctOptionId = answerKey.correctOptionId;
  }
  const draft = { content: { stem, options }, answerKey: { correctOptionId } };
  if (issues.length === 0) {
    try {
      validateSingleChoiceQuestion(draft.content, draft.answerKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      issues.push(
        /Option IDs must be unique/.test(message)
          ? { field: "content.options", issue: "duplicate-id" }
          : { field: "answerKey.correctOptionId", issue: "unknown-option" },
      );
    }
  }
  return draft;
}

function readTopic(
  fields: Record<string, unknown>,
  issues: ErrorDetail[],
): string | null | undefined {
  if (!("topicNodeId" in fields)) return undefined;
  const value = fields.topicNodeId;
  if (value === null) return null;
  if (!isUuid(value)) {
    issues.push({ field: "topicNodeId", issue: "invalid" });
    return undefined;
  }
  return value;
}

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof QuestionDraftAccessError) throw notFound();
    if (error instanceof QuestionDraftConflictError) {
      throw new ApiError(
        409,
        "revision-conflict",
        "The draft changed since you loaded it. Reload and try again.",
      );
    }
    if (error instanceof QuestionCodeTakenError) {
      throw new ApiError(
        409,
        "code-taken",
        "A question with this code already exists in this exam.",
      );
    }
    if (error instanceof QuestionTopicError) {
      throw validationError([{ field: "topicNodeId", issue: "not-a-topic" }]);
    }
    throw error;
  }
}

export function draftView(view: QuestionDraftView) {
  return {
    id: view.questionId,
    examId: view.examId,
    stableCode: view.stableCode,
    versionId: view.versionId,
    version: view.version,
    revision: view.revision,
    status: view.status,
    type: "single-choice",
    topicNodeId: view.topicNodeId,
    content: view.content,
    answerKey: view.answerKey,
    createdAt: view.createdAt.toISOString(),
    updatedAt: view.updatedAt.toISOString(),
  };
}

/**
 * Exam-scoped question authoring (backlog CT-2, docs/api/v1.md §15.2). These
 * routes return answer keys, so they are for `question.author` grants only;
 * student-facing routes must never reuse `draftView`.
 */
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@ApiUnauthorizedResponse({ description: "unauthorized" })
@Controller("admin/questions")
export class AdminQuestionsController {
  private readonly drafts: QuestionDraftRepository;

  constructor(drafts: QuestionDraftRepository) {
    this.drafts = drafts;
  }

  @Get()
  @ApiOperation({
    summary: "List an exam's newest 100 questions (no answer keys)",
  })
  @ApiQuery({ name: "examId", required: true })
  @ApiQuery({ name: "topicNodeId", required: false })
  @ApiOkResponse({ description: "Question summaries, newest edit first" })
  @ApiNotFoundResponse({ description: "Unknown exam or no author grant" })
  async list(
    @Req() request: ActorRequest,
    @Query() query: Record<string, unknown>,
  ): Promise<{
    data: Array<
      Omit<QuestionDraftSummary, "updatedAt" | "questionId"> & {
        id: string;
        updatedAt: string;
      }
    >;
  }> {
    const actor = actorId(request);
    const fields = readBody(query, ["examId", "topicNodeId"]);
    const issues: ErrorDetail[] = [];
    if (!isUuid(fields.examId))
      issues.push({ field: "examId", issue: "invalid" });
    const topic = fields.topicNodeId;
    if (topic !== undefined && !isUuid(topic)) {
      issues.push({ field: "topicNodeId", issue: "invalid" });
    }
    if (issues.length > 0) throw validationError(issues);
    const rows = await mapped(() =>
      this.drafts.list(
        actor,
        fields.examId as string,
        (topic as string | undefined) ?? null,
      ),
    );
    return {
      data: rows.map(({ questionId, updatedAt, ...rest }) => ({
        id: questionId,
        ...rest,
        updatedAt: updatedAt.toISOString(),
      })),
    };
  }

  @Post()
  @ApiOperation({ summary: "Create a single-choice question draft" })
  @ApiCreatedResponse({ description: "Draft with its answer key" })
  @ApiNotFoundResponse({ description: "Unknown exam or no author grant" })
  @ApiConflictResponse({ description: "code-taken" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async create(@Req() request: ActorRequest, @Body() body: unknown) {
    const actor = actorId(request);
    const fields = readBody(body, [
      "examId",
      "stableCode",
      "content",
      "answerKey",
      "topicNodeId",
    ]);
    const issues: ErrorDetail[] = [];
    if (!isUuid(fields.examId))
      issues.push({ field: "examId", issue: "invalid" });
    if (
      typeof fields.stableCode !== "string" ||
      !STABLE_CODE.test(fields.stableCode)
    ) {
      issues.push({ field: "stableCode", issue: "invalid" });
    }
    const draft = readDraft(fields, issues);
    const topicNodeId = readTopic(fields, issues);
    if (issues.length > 0) throw validationError(issues.slice(0, 10));
    const receipt = await mapped(() =>
      this.drafts.create(actor, {
        examId: fields.examId as string,
        stableCode: fields.stableCode as string,
        ...draft,
        topicNodeId: topicNodeId ?? null,
      }),
    );
    const view = await mapped(() => this.drafts.get(actor, receipt.questionId));
    return { data: draftView(view) };
  }

  @Get(":questionId")
  @ApiOperation({
    summary: "Read a question's newest version with its answer key",
  })
  @ApiOkResponse({ description: "Draft view" })
  @ApiNotFoundResponse({ description: "Unknown question or no author grant" })
  async get(
    @Req() request: ActorRequest,
    @Param("questionId") questionId: string,
  ) {
    const actor = actorId(request);
    if (!isUuid(questionId)) throw notFound();
    return {
      data: draftView(await mapped(() => this.drafts.get(actor, questionId))),
    };
  }

  @Patch(":questionId/draft")
  @ApiOperation({
    summary: "Replace a draft's content and answer key (revision-checked)",
  })
  @ApiOkResponse({ description: "Updated draft view" })
  @ApiNotFoundResponse({
    description: "Unknown question, no draft or no grant",
  })
  @ApiConflictResponse({ description: "revision-conflict" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async update(
    @Req() request: ActorRequest,
    @Param("questionId") questionId: string,
    @Body() body: unknown,
  ) {
    const actor = actorId(request);
    const fields = readBody(body, [
      "revision",
      "content",
      "answerKey",
      "topicNodeId",
    ]);
    const issues: ErrorDetail[] = [];
    const revision = fields.revision;
    if (
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    ) {
      issues.push({ field: "revision", issue: "invalid" });
    }
    const draft = readDraft(fields, issues);
    const topicNodeId = readTopic(fields, issues);
    if (issues.length > 0) throw validationError(issues.slice(0, 10));
    if (!isUuid(questionId)) throw notFound();
    const versionId = await this.drafts.draftVersionId(questionId);
    if (!versionId) throw notFound();
    await mapped(() =>
      this.drafts.update(actor, versionId, revision as number, {
        ...draft,
        ...(topicNodeId === undefined ? {} : { topicNodeId }),
      }),
    );
    return {
      data: draftView(await mapped(() => this.drafts.get(actor, questionId))),
    };
  }
}
