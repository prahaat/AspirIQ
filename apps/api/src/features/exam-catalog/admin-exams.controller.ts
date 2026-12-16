import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { ApiError } from "../../platform/api-error";
import { readBody } from "../../platform/request-body";
import {
  AccessTokenGuard,
  type ActorRequest,
} from "../identity/access-token.guard";
import { validateExamConfig } from "./capabilities";
import { mapped, notFound } from "./catalog-errors";
import {
  EXAM_CODE,
  FieldReader,
  isUuid,
  LOCALE,
  MAX_SORT_ORDER,
  NODE_CODE,
  parseVersion,
  readNodeType,
  TITLE_BYTES,
} from "./catalog-input";
import {
  type CurriculumNode,
  ExamCatalog,
  type ExamSummary,
  type ExamVersionDetail,
  type UpdateNodeInput,
  type UpdateVersionInput,
} from "./exam-catalog";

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

function examParam(value: string): string {
  if (!isUuid(value)) throw notFound();
  return value;
}

function versionParam(value: string): number {
  const version = parseVersion(value);
  if (version === null) throw notFound();
  return version;
}

function requireChange(reader: FieldReader, fields: readonly string[]): void {
  if (!fields.some((field) => reader.has(field))) {
    reader.issues.push({ field: "body", issue: "empty" });
  }
}

export function versionView(detail: ExamVersionDetail) {
  return {
    examId: detail.examId,
    examCode: detail.examCode,
    version: detail.version,
    status: detail.status,
    title: detail.title,
    locale: detail.locale,
    config: detail.config,
    publishedAt: detail.publishedAt?.toISOString() ?? null,
    nodes: detail.nodes,
  };
}

/**
 * Exam-scoped catalog administration (backlog CT-1, docs/api/v1.md §15.2).
 * Unknown exams and exams outside the actor's grants both answer 404.
 */
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@ApiUnauthorizedResponse({ description: "unauthorized" })
@Controller("admin/exams")
export class AdminExamsController {
  private readonly catalog: ExamCatalog;
  private readonly logger = new Logger("ExamCatalog");

  constructor(catalog: ExamCatalog) {
    this.catalog = catalog;
  }

  @Get()
  @ApiOperation({ summary: "List exams I can configure or publish" })
  @ApiOkResponse({ description: "Exams in my grants" })
  async list(@Req() request: ActorRequest): Promise<{ data: ExamSummary[] }> {
    return { data: await this.catalog.listForAdmin(actorId(request)) };
  }

  @Post()
  @ApiOperation({ summary: "Create an exam with draft version 1" })
  @ApiCreatedResponse({ description: "Exam and draft version created" })
  @ApiForbiddenResponse({ description: "Needs a global exam.configure grant" })
  @ApiConflictResponse({ description: "code-taken" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async create(@Req() request: ActorRequest, @Body() body: unknown) {
    const actor = actorId(request);
    const reader = new FieldReader(readBody(body, ["code", "title", "locale"]));
    const code = reader.pattern("code", EXAM_CODE);
    const title = reader.text("title", TITLE_BYTES);
    const locale = reader.pattern("locale", LOCALE);
    reader.done();
    const detail = await mapped(() =>
      this.catalog.createExam(actor, { code, title, locale }),
    );
    return { data: versionView(detail) };
  }

  @Post(":examId/versions")
  @ApiOperation({
    summary: "Start the next draft version from the latest version",
  })
  @ApiCreatedResponse({ description: "Draft version created" })
  @ApiNotFoundResponse({ description: "Unknown exam or not in my grants" })
  @ApiConflictResponse({ description: "draft-exists" })
  async createVersion(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Body() body: unknown,
  ) {
    const actor = actorId(request);
    readBody(body ?? {}, []);
    const detail = await mapped(() =>
      this.catalog.createDraftVersion(actor, examParam(examId)),
    );
    return { data: versionView(detail) };
  }

  @Get(":examId/versions/:version")
  @ApiOperation({ summary: "Read an exam version with its curriculum" })
  @ApiOkResponse({ description: "Version and flat node list" })
  @ApiNotFoundResponse({ description: "Unknown or not in my grants" })
  async getVersion(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
  ) {
    const actor = actorId(request);
    const detail = await mapped(() =>
      this.catalog.getVersion(actor, examParam(examId), versionParam(version)),
    );
    return { data: versionView(detail) };
  }

  @Patch(":examId/versions/:version")
  @ApiOperation({ summary: "Edit a draft version's title, locale or config" })
  @ApiOkResponse({ description: "Updated draft" })
  @ApiConflictResponse({ description: "version-published" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async updateVersion(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
    @Body() body: unknown,
  ) {
    const actor = actorId(request);
    const fields = readBody(body, ["title", "locale", "config"]);
    const reader = new FieldReader(fields);
    requireChange(reader, ["title", "locale", "config"]);
    const input: UpdateVersionInput = {};
    if (reader.has("title")) input.title = reader.text("title", TITLE_BYTES);
    if (reader.has("locale")) input.locale = reader.pattern("locale", LOCALE);
    reader.done();
    if (reader.has("config")) {
      input.config = await mapped(async () =>
        validateExamConfig(fields.config),
      );
    }
    const detail = await mapped(() =>
      this.catalog.updateVersion(
        actor,
        examParam(examId),
        versionParam(version),
        input,
      ),
    );
    return { data: versionView(detail) };
  }

  @Post(":examId/versions/:version/nodes")
  @ApiOperation({ summary: "Add a subject, chapter or topic to a draft" })
  @ApiCreatedResponse({ description: "Node created" })
  @ApiConflictResponse({
    description: "version-published, node-code-taken or node-limit",
  })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async addNode(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
    @Body() body: unknown,
  ): Promise<{ data: CurriculumNode }> {
    const actor = actorId(request);
    const fields = readBody(body, [
      "parentId",
      "nodeType",
      "code",
      "name",
      "sortOrder",
    ]);
    const reader = new FieldReader(fields);
    const parentId = fields.parentId ?? null;
    if (parentId !== null && !isUuid(parentId)) {
      reader.issues.push({ field: "parentId", issue: "invalid" });
    }
    const nodeType = readNodeType(reader);
    const code = reader.pattern("code", NODE_CODE);
    const name = reader.text("name", TITLE_BYTES);
    const sortOrder = reader.has("sortOrder")
      ? reader.integer("sortOrder", 0, MAX_SORT_ORDER)
      : 0;
    reader.done();
    const node = await mapped(() =>
      this.catalog.addNode(actor, examParam(examId), versionParam(version), {
        parentId: parentId as string | null,
        nodeType,
        code,
        name,
        sortOrder,
      }),
    );
    return { data: node };
  }

  @Patch(":examId/versions/:version/nodes/:nodeId")
  @ApiOperation({ summary: "Rename or reorder a draft node" })
  @ApiOkResponse({ description: "Node updated" })
  @ApiConflictResponse({ description: "version-published" })
  @ApiUnprocessableEntityResponse({ description: "validation-error" })
  async updateNode(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
    @Param("nodeId") nodeId: string,
    @Body() body: unknown,
  ): Promise<{ data: CurriculumNode }> {
    const actor = actorId(request);
    const reader = new FieldReader(readBody(body, ["name", "sortOrder"]));
    requireChange(reader, ["name", "sortOrder"]);
    const input: UpdateNodeInput = {};
    if (reader.has("name")) input.name = reader.text("name", TITLE_BYTES);
    if (reader.has("sortOrder")) {
      input.sortOrder = reader.integer("sortOrder", 0, MAX_SORT_ORDER);
    }
    reader.done();
    if (!isUuid(nodeId)) throw notFound();
    const node = await mapped(() =>
      this.catalog.updateNode(
        actor,
        examParam(examId),
        versionParam(version),
        nodeId,
        input,
      ),
    );
    return { data: node };
  }

  @Delete(":examId/versions/:version/nodes/:nodeId")
  @HttpCode(204)
  @ApiOperation({ summary: "Delete a draft node that has no children" })
  @ApiNoContentResponse({ description: "Deleted" })
  @ApiConflictResponse({
    description: "version-published or node-has-children",
  })
  async deleteNode(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
    @Param("nodeId") nodeId: string,
  ): Promise<void> {
    const actor = actorId(request);
    if (!isUuid(nodeId)) throw notFound();
    await mapped(() =>
      this.catalog.deleteNode(
        actor,
        examParam(examId),
        versionParam(version),
        nodeId,
      ),
    );
  }

  @Post(":examId/versions/:version/publish")
  @HttpCode(200)
  @ApiOperation({ summary: "Publish a draft; it becomes immutable" })
  @ApiOkResponse({ description: "Published version" })
  @ApiConflictResponse({ description: "version-published" })
  @ApiUnprocessableEntityResponse({
    description: "validation-error: the draft is incomplete",
  })
  async publish(
    @Req() request: ActorRequest,
    @Param("examId") examId: string,
    @Param("version") version: string,
  ) {
    const actor = actorId(request);
    const detail = await mapped(() =>
      this.catalog.publish(actor, examParam(examId), versionParam(version)),
    );
    // Until AZ-1 adds the audit table, publication is recorded in the log.
    this.logger.log(
      `Exam version published: exam=${detail.examId} version=${detail.version} actor=${actor}`,
    );
    return { data: versionView(detail) };
  }
}
