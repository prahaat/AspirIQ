import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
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
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { ErrorDetail } from "../../platform/api-error";
import { isUuid, readBody, validationError } from "../../platform/request-body";
import {
  AccessTokenGuard,
  type ActorRequest,
} from "../identity/access-token.guard";
import { actorId, mapped, notFound, templateView } from "./delivery-errors";
import { TestGenerator, type TestReceipt } from "./test-generation";
import { TestTemplates } from "./test-templates";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;

function receiptView(receipt: Omit<TestReceipt, "replayed">) {
  return {
    testId: receipt.testId,
    templateId: receipt.templateId,
    templateVersion: receipt.templateVersion,
    examId: receipt.examId,
    title: receipt.title,
    questionCount: receipt.questionCount,
    durationSeconds: receipt.durationSeconds,
    selectionVersion: receipt.selectionVersion,
    generatedAt: receipt.generatedAt.toISOString(),
  };
}

/** Student test generation (backlog TS-1, docs/api/v1.md §15.2). */
@ApiTags("tests")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@ApiUnauthorizedResponse({ description: "unauthorized" })
@Controller()
export class TestsController {
  private readonly templates: TestTemplates;
  private readonly generator: TestGenerator;

  constructor(templates: TestTemplates, generator: TestGenerator) {
    this.templates = templates;
    this.generator = generator;
  }

  @Get("test-templates")
  @ApiOperation({ summary: "Published test templates of an exam" })
  @ApiQuery({ name: "examId", required: true })
  @ApiOkResponse({ description: "Newest published version of each template" })
  async listTemplates(
    @Req() request: ActorRequest,
    @Query() query: Record<string, unknown>,
  ) {
    actorId(request);
    const fields = readBody(query, ["examId"]);
    if (!isUuid(fields.examId)) {
      throw validationError([{ field: "examId", issue: "invalid" }]);
    }
    const templates = await this.templates.listPublished(fields.examId);
    return { data: templates.map(templateView) };
  }

  @Post("tests")
  @ApiOperation({ summary: "Generate a test from a published template" })
  @ApiHeader({ name: "Idempotency-Key", required: false })
  @ApiCreatedResponse({ description: "Test generated" })
  @ApiOkResponse({ description: "Same Idempotency-Key: the earlier test" })
  @ApiNotFoundResponse({ description: "Unknown or unpublished template" })
  @ApiConflictResponse({
    description: "insufficient-questions or idempotency-key-reused",
  })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async generate(
    @Req() request: ActorRequest,
    @Res({ passthrough: true }) response: { status(code: number): unknown },
    @Body() body: unknown,
    @Headers("idempotency-key") key: string | undefined,
  ) {
    const actor = actorId(request);
    const fields = readBody(body, ["templateId"]);
    const issues: ErrorDetail[] = [];
    if (!isUuid(fields.templateId))
      issues.push({ field: "templateId", issue: "invalid" });
    if (key !== undefined && !IDEMPOTENCY_KEY.test(key))
      issues.push({ field: "Idempotency-Key", issue: "invalid" });
    if (issues.length > 0) throw validationError(issues);
    const receipt = await mapped(() =>
      this.generator.generate(actor, fields.templateId as string, key ?? null),
    );
    response.status(receipt.replayed ? 200 : 201);
    return { data: receiptView(receipt) };
  }

  @Get("tests/:testId")
  @ApiOperation({ summary: "Your test with its questions (no answer keys)" })
  @ApiOkResponse({ description: "Test snapshot" })
  @ApiNotFoundResponse({ description: "Unknown test or not yours" })
  async get(@Req() request: ActorRequest, @Param("testId") testId: string) {
    const actor = actorId(request);
    if (!isUuid(testId)) throw notFound();
    const test = await mapped(() => this.generator.get(actor, testId));
    return {
      data: {
        ...receiptView(test),
        items: test.items.map((item) => ({
          position: item.position,
          questionVersionId: item.questionVersionId,
          sectionCode: item.sectionCode,
          marks: item.marks,
          negativeMarks: item.negativeMarks,
          type: item.type,
          stem: item.stem,
          options: item.options.map((option) => ({
            id: option.id,
            text: option.text,
          })),
        })),
      },
    };
  }
}
