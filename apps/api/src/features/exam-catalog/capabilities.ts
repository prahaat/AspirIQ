/**
 * Capability registry stub (ADR 0002, Proposed). Exam configuration is data,
 * but it may only reference capabilities registered here in reviewed code.
 * Adding a capability needs a software release.
 */

export interface ErrorIssue {
  field: string;
  issue: string;
}

/** Curriculum node types and the parent type each one must sit under. */
export const NODE_TYPES: Readonly<Record<string, string | null>> = {
  subject: null,
  chapter: "subject",
  topic: "chapter",
};

/** Question types that delivery and scoring code can handle today. */
export const QUESTION_TYPES: readonly string[] = ["single-choice"];

export const MAX_NODES_PER_VERSION = 5000;

export interface ExamConfig {
  questionTypes: string[];
}

export class CatalogValidationError extends Error {
  readonly issues: readonly ErrorIssue[];

  constructor(issues: readonly ErrorIssue[]) {
    super("Exam catalog input is invalid");
    this.name = "CatalogValidationError";
    this.issues = issues;
  }
}

/**
 * Validates an exam version's `config_json`. Unknown keys and unregistered
 * capabilities are rejected (REQ-002 AC-2). An empty object is a valid draft.
 */
export function validateExamConfig(value: unknown): Partial<ExamConfig> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CatalogValidationError([
      { field: "config", issue: "must-be-object" },
    ]);
  }
  const issues: ErrorIssue[] = [];
  const config: Partial<ExamConfig> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key !== "questionTypes") {
      issues.push({ field: "config", issue: "unknown-field" });
      continue;
    }
    if (
      !Array.isArray(entry) ||
      entry.length > QUESTION_TYPES.length ||
      new Set(entry).size !== entry.length
    ) {
      issues.push({ field: "config.questionTypes", issue: "invalid" });
    } else if (
      entry.some(
        (type) => typeof type !== "string" || !QUESTION_TYPES.includes(type),
      )
    ) {
      issues.push({
        field: "config.questionTypes",
        issue: "unregistered-capability",
      });
    } else {
      config.questionTypes = entry as string[];
    }
  }
  if (issues.length > 0) throw new CatalogValidationError(issues.slice(0, 5));
  return config;
}

/** Checks that a draft is complete enough to publish. */
export function publishIssues(
  config: Partial<ExamConfig>,
  nodeTypes: readonly string[],
): ErrorIssue[] {
  const issues: ErrorIssue[] = [];
  if (!config.questionTypes || config.questionTypes.length === 0) {
    issues.push({ field: "config.questionTypes", issue: "required" });
  }
  if (!nodeTypes.includes("subject")) {
    issues.push({ field: "nodes", issue: "subject-required" });
  }
  return issues;
}
