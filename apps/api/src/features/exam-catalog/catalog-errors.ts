import { ApiError } from "../../platform/api-error";
import { validationError } from "../../platform/request-body";
import { CatalogValidationError } from "./capabilities";
import {
  ExamConflictError,
  ExamForbiddenError,
  ExamNotFoundError,
} from "./exam-catalog";

export function notFound(): ApiError {
  return new ApiError(
    404,
    "not-found",
    "The requested resource was not found.",
  );
}

const CONFLICT_MESSAGES: Readonly<Record<string, string>> = {
  "code-taken": "An exam with this code already exists.",
  "draft-exists": "This exam already has a draft version.",
  "version-published": "Published exam versions cannot be changed.",
  "node-code-taken": "A curriculum node with this code already exists.",
  "node-has-children": "Remove the child nodes first.",
  "node-limit": "This exam version has reached its node limit.",
};

/** Maps catalog domain errors to the API error envelope (§15.5). */
export function toApiError(error: unknown): unknown {
  if (error instanceof ExamNotFoundError) return notFound();
  if (error instanceof ExamForbiddenError) {
    return new ApiError(
      403,
      "forbidden",
      "You do not have permission to do this.",
    );
  }
  if (error instanceof ExamConflictError) {
    return new ApiError(
      409,
      error.reason,
      CONFLICT_MESSAGES[error.reason] ?? "The request conflicts.",
    );
  }
  if (error instanceof CatalogValidationError) {
    return validationError(error.issues);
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
