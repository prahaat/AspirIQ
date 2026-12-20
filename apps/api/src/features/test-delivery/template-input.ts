import type { ErrorDetail } from "../../platform/api-error";

/** A template section: draw `questionCount` questions from one subject. */
export interface TemplateSection {
  subjectCode: string;
  questionCount: number;
}

export interface TemplateSettings {
  title: string;
  mode: "full" | "subject";
  durationSeconds: number;
  marksCorrect: number;
  marksIncorrect: number;
  sections: TemplateSection[];
}

export const TEMPLATE_CODE = /^[A-Z][A-Z0-9_-]{1,63}$/;
const SUBJECT_CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
export const MAX_SECTIONS = 10;
export const MAX_SECTION_QUESTIONS = 200;
export const MAX_TEST_QUESTIONS = 300;
const MAX_TITLE_CHARS = 200;
const MODES = ["full", "subject"] as const;

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127;
  });
}

function boundedInteger(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/**
 * Validates template settings. With `partial`, missing fields are allowed
 * (draft edits); the merged result is validated again in full before saving.
 */
export function readTemplateSettings(
  fields: Record<string, unknown>,
  issues: ErrorDetail[],
  partial = false,
): Partial<TemplateSettings> {
  const settings: Partial<TemplateSettings> = {};
  const present = (key: string) => fields[key] !== undefined;
  const need = (key: string) => !partial || present(key);

  if (need("title")) {
    const raw = fields.title;
    const title = typeof raw === "string" ? raw.trim() : "";
    if (
      title === "" ||
      [...title].length > MAX_TITLE_CHARS ||
      hasControlCharacters(title)
    ) {
      issues.push({ field: "title", issue: "invalid" });
    } else settings.title = title;
  }
  if (need("mode")) {
    const mode = fields.mode;
    if (
      typeof mode !== "string" ||
      !(MODES as readonly string[]).includes(mode)
    )
      issues.push({ field: "mode", issue: "invalid" });
    else settings.mode = mode as TemplateSettings["mode"];
  }
  if (need("durationSeconds")) {
    if (!boundedInteger(fields.durationSeconds, 60, 14400))
      issues.push({ field: "durationSeconds", issue: "invalid" });
    else settings.durationSeconds = fields.durationSeconds;
  }
  if (need("marksCorrect")) {
    if (!boundedInteger(fields.marksCorrect, 1, 100))
      issues.push({ field: "marksCorrect", issue: "invalid" });
    else settings.marksCorrect = fields.marksCorrect;
  }
  if (need("marksIncorrect")) {
    if (!boundedInteger(fields.marksIncorrect, 0, 100))
      issues.push({ field: "marksIncorrect", issue: "invalid" });
    else settings.marksIncorrect = fields.marksIncorrect;
  }
  if (need("sections")) {
    const sections = readSections(fields.sections, issues);
    if (sections) settings.sections = sections;
  }
  return settings;
}

function readSections(
  value: unknown,
  issues: ErrorDetail[],
): TemplateSection[] | undefined {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAX_SECTIONS
  ) {
    issues.push({ field: "sections", issue: "invalid" });
    return undefined;
  }
  const sections: TemplateSection[] = [];
  const seen = new Set<string>();
  let valid = true;
  value.forEach((entry: unknown, index) => {
    const field = `sections[${index}]`;
    if (
      typeof entry !== "object" ||
      entry === null ||
      Array.isArray(entry) ||
      Object.keys(entry).some(
        (key) => key !== "subjectCode" && key !== "questionCount",
      )
    ) {
      issues.push({ field, issue: "invalid" });
      valid = false;
      return;
    }
    const { subjectCode, questionCount } = entry as Record<string, unknown>;
    if (typeof subjectCode !== "string" || !SUBJECT_CODE.test(subjectCode)) {
      issues.push({ field: `${field}.subjectCode`, issue: "invalid" });
      valid = false;
    } else if (seen.has(subjectCode)) {
      issues.push({ field: `${field}.subjectCode`, issue: "duplicate" });
      valid = false;
    } else seen.add(subjectCode);
    if (!boundedInteger(questionCount, 1, MAX_SECTION_QUESTIONS)) {
      issues.push({ field: `${field}.questionCount`, issue: "invalid" });
      valid = false;
    }
    if (valid) {
      sections.push({
        subjectCode: subjectCode as string,
        questionCount: questionCount as number,
      });
    }
  });
  if (!valid) return undefined;
  if (totalQuestions(sections) > MAX_TEST_QUESTIONS) {
    issues.push({ field: "sections", issue: "too-many-questions" });
    return undefined;
  }
  return sections;
}

export function totalQuestions(sections: readonly TemplateSection[]): number {
  return sections.reduce((sum, section) => sum + section.questionCount, 0);
}

/** Cross-field rules that apply to complete settings. */
export function checkTemplateSettings(
  settings: TemplateSettings,
  issues: ErrorDetail[],
): void {
  if (settings.mode === "subject" && settings.sections.length !== 1) {
    issues.push({ field: "sections", issue: "subject-mode-needs-one" });
  }
}
