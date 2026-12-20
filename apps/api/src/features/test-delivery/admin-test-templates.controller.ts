import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import type { ErrorDetail } from "../../platform/api-error";
import { isUuid, readBody, validationError } from "../../platform/request-body";
import {
  AccessTokenGuard,
  type ActorRequest,
} from "../identity/access-token.guard";
import { actorId, mapped, notFound, templateView } from "./delivery-errors";
import {
  readTemplateSettings,
  TEMPLATE_CODE,
  type TemplateSettings,
} from "./template-input";
import { TestTemplates } from "./test-templates";

const SETTING_FIELDS = [
  "title",
  "mode",
  "durationSeconds",
  "marksCorrect",
  "marksIncorrect",
  "sections",
];

/**
 * Test template administration (backlog TS-1). Global or exam-scoped
 * `exam.configure` edits; `exam.publish` publishes. Unknown templates and
 * templates outside your grants answer 404.
 */
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@ApiUnauthorizedResponse({ description: "unauthorized" })
@Controller("admin/test-templates")
export class AdminTestTemplatesController {
  private readonly templates: TestTemplates;

  constructor(templates: TestTemplates) {
    this.templates = templates;
  }

  @Get()
  @ApiOperation({ summary: "List an exam's templates (newest version each)" })
  @ApiQuery({ name: "examId", required: true })
  @ApiOkResponse({ description: "Templates ordered by code" })
  @ApiNotFoundResponse({ description: "Unknown exam or no exam grant" })
  async list(
    @Req() request: ActorRequest,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = actorId(request);
    const fields = readBody(query, ["examId"]);
    if (!isUuid(fields.examId)) {
      throw validationError([{ field: "examId", issue: "invalid" }]);
    }
    const examId = fields.examId;
    const templates = await mapped(() => this.templates.list(actor, examId));
    return { data: templates.map(templateView) };
  }

  @Post()
  @ApiOperation({ summary: "Create a template with a draft version 1" })
  @ApiCreatedResponse({ description: "Template created" })
  @ApiNotFoundResponse({ description: "Unknown exam or no exam grant" })
  @ApiConflictResponse({ description: "code-taken" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async create(@Req() request: ActorRequest, @Body() body: unknown) {
    const actor = actorId(request);
    const fields = readBody(body, ["examId", "code", ...SETTING_FIELDS]);
    const issues: ErrorDetail[] = [];
    if (!isUuid(fields.examId))
      issues.push({ field: "examId", issue: "invalid" });
    if (typeof fields.code !== "string" || !TEMPLATE_CODE.test(fields.code))
      issues.push({ field: "code", issue: "invalid" });
    const settings = readTemplateSettings(fields, issues);
    if (issues.length > 0) throw validationError(issues.slice(0, 10));
    const template = await mapped(() =>
      this.templates.create(
        actor,
        fields.examId as string,
        fields.code as string,
        settings as TemplateSettings,
      ),
    );
    return { data: templateView(template) };
  }

  @Get(":templateId")
  @ApiOperation({ summary: "Read a template's newest version" })
  @ApiOkResponse({ description: "Template" })
  @ApiNotFoundResponse({ description: "Unknown template or no exam grant" })
  async get(
    @Req() request: ActorRequest,
    @Param("templateId") templateId: string,
  ) {
    const actor = actorId(request);
    if (!isUuid(templateId)) throw notFound();
    const template = await mapped(() => this.templates.get(actor, templateId));
    return { data: templateView(template) };
  }

  @Patch(":templateId/draft")
  @ApiOperation({ summary: "Edit the draft version" })
  @ApiOkResponse({ description: "Updated template" })
  @ApiConflictResponse({ description: "no-draft" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async update(
    @Req() request: ActorRequest,
    @Param("templateId") templateId: string,
    @Body() body: unknown,
  ) {
    const actor = actorId(request);
    const fields = readBody(body, SETTING_FIELDS);
    const issues: ErrorDetail[] = [];
    if (Object.keys(fields).length === 0)
      issues.push({ field: "body", issue: "empty" });
    const changes = readTemplateSettings(fields, issues, true);
    if (issues.length > 0) throw validationError(issues.slice(0, 10));
    if (!isUuid(templateId)) throw notFound();
    const template = await mapped(() =>
      this.templates.updateDraft(actor, templateId, changes),
    );
    return { data: templateView(template) };
  }

  @Post(":templateId/drafts")
  @ApiOperation({ summary: "Start a new draft copied from the published one" })
  @ApiCreatedResponse({ description: "Draft created" })
  @ApiConflictResponse({ description: "draft-exists" })
  async createDraft(
    @Req() request: ActorRequest,
    @Param("templateId") templateId: string,
  ) {
    const actor = actorId(request);
    if (!isUuid(templateId)) throw notFound();
    const template = await mapped(() =>
      this.templates.createDraft(actor, templateId),
    );
    return { data: templateView(template) };
  }

  @Post(":templateId/publish")
  @HttpCode(200)
  @ApiOperation({ summary: "Publish the draft (sections must be subjects)" })
  @ApiOkResponse({ description: "Published template" })
  @ApiConflictResponse({ description: "no-draft or exam-not-published" })
  @ApiUnprocessableEntityResponse({ description: "unknown-subject" })
  async publish(
    @Req() request: ActorRequest,
    @Param("templateId") templateId: string,
  ) {
    const actor = actorId(request);
    if (!isUuid(templateId)) throw notFound();
    const template = await mapped(() =>
      this.templates.publish(actor, templateId),
    );
    return { data: templateView(template) };
  }
}
