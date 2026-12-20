import { ApiError } from "../../platform/api-error";
import { validationError } from "../../platform/request-body";
import type { ActorRequest } from "../identity/access-token.guard";
import {
  IdempotencyKeyReusedError,
  TestNotFoundError,
  TestShortageError,
} from "./test-generation";
import {
  TemplateConflictError,
  TemplateNotFoundError,
  TemplateValidationError,
  type TemplateView,
} from "./test-templates";

export function notFound(): ApiError {
  return new ApiError(
    404,
    "not-found",
    "The requested resource was not found.",
  );
}

export function actorId(request: ActorRequest): string {
  if (!request.actor) {
    throw new ApiError(
      401,
      "unauthorized",
      "Authentication is required or has expired.",
    );
  }
  return request.actor.userId;
}

const CONFLICT_MESSAGES: Readonly<Record<string, string>> = {
  "code-taken": "A test template with this code already exists in this exam.",
  "draft-exists": "This template already has a draft version.",
  "no-draft": "This template has no draft version. Start a new draft first.",
  "exam-not-published": "The exam has no published curriculum yet.",
};

/** Maps test-delivery domain errors to the API error envelope (§15.5). */
export function toApiError(error: unknown): unknown {
  if (error instanceof TemplateNotFoundError) return notFound();
  if (error instanceof TestNotFoundError) return notFound();
  if (error instanceof TemplateConflictError) {
    return new ApiError(
      409,
      error.reason,
      CONFLICT_MESSAGES[error.reason] ?? "The request conflicts.",
    );
  }
  if (error instanceof TemplateValidationError) {
    return validationError(error.issues);
  }
  if (error instanceof IdempotencyKeyReusedError) {
    return new ApiError(
      409,
      "idempotency-key-reused",
      "This Idempotency-Key was already used for a different request.",
    );
  }
  if (error instanceof TestShortageError) {
    return new ApiError(
      409,
      "insufficient-questions",
      "There are not enough published questions for this test.",
      error.shortfalls.map((shortfall) => ({
        field: `sections.${shortfall.subjectCode}`,
        issue: `needs-${shortfall.needed}-has-${shortfall.available}`,
      })),
    );
  }
  return error;
}

export async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toApiError(error);
  }
}

export function templateView(template: TemplateView) {
  return {
    id: template.id,
    examId: template.examId,
    code: template.code,
    versionId: template.versionId,
    version: template.version,
    status: template.status,
    title: template.title,
    mode: template.mode,
    durationSeconds: template.durationSeconds,
    marksCorrect: template.marksCorrect,
    marksIncorrect: template.marksIncorrect,
    questionCount: template.questionCount,
    sections: template.sections,
    publishedAt: template.publishedAt?.toISOString() ?? null,
    updatedAt: template.updatedAt.toISOString(),
  };
}
