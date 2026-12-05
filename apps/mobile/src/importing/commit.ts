export interface ImportOption {
  id: string;
  text: string;
}

export interface ImportQuestion {
  question: string;
  options: readonly ImportOption[];
  answer: string;
  explanation?: string;
}

export interface ReviewedImport {
  questions: readonly ImportQuestion[];
  rightsConfirmed: boolean;
  reviewConfirmed: boolean;
  attributionRequired: boolean;
  attribution?: string;
}

export interface ImportStore {
  // Resolve only after all questions are committed durably as pending review.
  saveAtomically(
    questions: readonly ImportQuestion[],
    attribution: string | null,
  ): Promise<void>;
}

export class OriginalDeletionError extends Error {
  constructor(cause: unknown) {
    super(
      "Questions were saved, but deletion of the original could not be confirmed; check and delete it manually",
      { cause },
    );
    this.name = "OriginalDeletionError";
  }
}

function requireText(
  value: unknown,
  description: string,
): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${description} must not be empty`);
  }
}

function validateImport(reviewed: ReviewedImport): void {
  if (reviewed.rightsConfirmed !== true) {
    throw new Error("Permission to use the document must be confirmed");
  }
  if (reviewed.reviewConfirmed !== true) {
    throw new Error("Extracted questions and answers must be reviewed");
  }
  if (typeof reviewed.attributionRequired !== "boolean") {
    throw new TypeError("Attribution requirement must be specified");
  }
  if (reviewed.attributionRequired) {
    requireText(reviewed.attribution, "Attribution");
  } else if (reviewed.attribution !== undefined) {
    requireText(reviewed.attribution, "Attribution");
  }
  if (!Array.isArray(reviewed.questions) || reviewed.questions.length === 0) {
    throw new Error("At least one question is required");
  }
  for (const question of reviewed.questions) {
    requireText(question.question, "Question");
    if (!Array.isArray(question.options) || question.options.length < 2) {
      throw new Error("Each question must have at least two options");
    }
    const optionIds = new Set<string>();
    for (const option of question.options) {
      requireText(option.id, "Option ID");
      requireText(option.text, "Option text");
      if (optionIds.has(option.id)) {
        throw new Error("Option IDs must be unique within a question");
      }
      optionIds.add(option.id);
    }
    requireText(question.answer, "Answer");
    if (!optionIds.has(question.answer)) {
      throw new Error("The answer must match an option ID");
    }
    if (question.explanation !== undefined) {
      requireText(question.explanation, "Explanation");
    }
  }
}

export async function commitReviewedImport(
  reviewed: ReviewedImport,
  store: ImportStore,
  deleteOriginal: () => Promise<"deleted" | "unavailable">,
): Promise<"deleted" | "manual-deletion-required"> {
  validateImport(reviewed);
  const questions = reviewed.questions.map((question) => ({
    question: question.question,
    options: question.options.map((option) => ({
      id: option.id,
      text: option.text,
    })),
    answer: question.answer,
    ...(question.explanation === undefined
      ? {}
      : { explanation: question.explanation }),
  }));
  await store.saveAtomically(questions, reviewed.attribution ?? null);
  try {
    const result = await deleteOriginal();
    if (result === "deleted") return "deleted";
    if (result === "unavailable") return "manual-deletion-required";
    throw new Error("Unrecognized original deletion result");
  } catch (error) {
    throw new OriginalDeletionError(error);
  }
}
