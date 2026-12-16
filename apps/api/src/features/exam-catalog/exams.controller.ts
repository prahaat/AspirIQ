import { Controller, Get, Param } from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { mapped, notFound } from "./catalog-errors";
import { isUuid } from "./catalog-input";
import {
  type CurriculumNode,
  ExamCatalog,
  type PublishedExam,
} from "./exam-catalog";

interface CurriculumTreeNode {
  id: string;
  nodeType: string;
  code: string;
  name: string;
  children: CurriculumTreeNode[];
}

function examView(exam: PublishedExam) {
  return {
    id: exam.id,
    code: exam.code,
    version: exam.version,
    title: exam.title,
    locale: exam.locale,
    config: exam.config,
    publishedAt: exam.publishedAt.toISOString(),
  };
}

/** Builds the nested tree from an ordered flat list. */
export function buildTree(
  nodes: readonly CurriculumNode[],
): CurriculumTreeNode[] {
  const byId = new Map<string, CurriculumTreeNode>();
  for (const node of nodes) {
    byId.set(node.id, {
      id: node.id,
      nodeType: node.nodeType,
      code: node.code,
      name: node.name,
      children: [],
    });
  }
  const roots: CurriculumTreeNode[] = [];
  for (const node of nodes) {
    const view = byId.get(node.id);
    if (!view) continue;
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    (parent ? parent.children : roots).push(view);
  }
  return roots;
}

/** Published exam catalog (docs/api/v1.md §15.2). Public, read-only. */
@ApiTags("exams")
@Controller("exams")
export class ExamsController {
  private readonly catalog: ExamCatalog;

  constructor(catalog: ExamCatalog) {
    this.catalog = catalog;
  }

  @Get()
  @ApiOperation({ summary: "List published exams" })
  @ApiOkResponse({
    description: "Active exams with their newest published version",
  })
  async list() {
    const exams = await this.catalog.listPublished();
    return { data: exams.map(examView) };
  }

  @Get(":examId")
  @ApiOperation({ summary: "Read a published exam's configuration" })
  @ApiOkResponse({ description: "Newest published version" })
  @ApiNotFoundResponse({ description: "Unknown or unpublished exam" })
  async get(@Param("examId") examId: string) {
    if (!isUuid(examId)) throw notFound();
    const exam = await mapped(() => this.catalog.getPublished(examId));
    return { data: examView(exam) };
  }

  @Get(":examId/curriculum")
  @ApiOperation({ summary: "Read a published exam's curriculum tree" })
  @ApiOkResponse({ description: "Subjects, chapters and topics in order" })
  @ApiNotFoundResponse({ description: "Unknown or unpublished exam" })
  async curriculum(@Param("examId") examId: string) {
    if (!isUuid(examId)) throw notFound();
    const { exam, nodes } = await mapped(() =>
      this.catalog.publishedCurriculum(examId),
    );
    return {
      data: {
        examId: exam.id,
        version: exam.version,
        subjects: buildTree(nodes),
      },
    };
  }
}
