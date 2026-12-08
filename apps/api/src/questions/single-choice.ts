export interface SingleChoiceContent {
  stem: string;
  options: readonly { id: string; text: string }[];
}

export interface SingleChoiceAnswerKey {
  correctOptionId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonemptyText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIdentifier(value: unknown): value is string {
  return isNonemptyText(value) && value === value.trim();
}

export function validateSingleChoiceQuestion(
  content: unknown,
  answerKey: unknown,
): void {
  if (!isRecord(content) || !isNonemptyText(content.stem)) {
    throw new TypeError("A single-choice question requires a nonempty stem");
  }
  if (!Array.isArray(content.options) || content.options.length < 2) {
    throw new TypeError(
      "A single-choice question requires at least two options",
    );
  }

  const optionIds = new Set<string>();
  for (const option of content.options) {
    if (
      !isRecord(option) ||
      !isIdentifier(option.id) ||
      !isNonemptyText(option.text)
    ) {
      throw new TypeError("Each option requires a valid ID and nonempty text");
    }
    if (optionIds.has(option.id)) {
      throw new TypeError("Option IDs must be unique");
    }
    optionIds.add(option.id);
  }

  if (
    !isRecord(answerKey) ||
    !isIdentifier(answerKey.correctOptionId) ||
    !optionIds.has(answerKey.correctOptionId)
  ) {
    throw new TypeError("The answer key must reference one existing option");
  }
}
