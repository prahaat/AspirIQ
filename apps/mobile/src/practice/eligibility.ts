export type ReviewStatus = "approved" | "pending" | "rejected";
export type PracticeRights = "permitted" | "unknown" | "prohibited";

export interface PracticeCandidate {
  id: string;
  reviewStatus: ReviewStatus;
  rights: PracticeRights;
}

export interface SelectedQuestion {
  id: string;
  verification: "approved" | "unverified";
}

export interface PracticeSelection {
  questions: readonly SelectedQuestion[];
  containsUnverified: boolean;
}

export function selectPracticeQuestions(
  candidates: readonly PracticeCandidate[],
  allowUnverified = false,
): PracticeSelection {
  if (typeof allowUnverified !== "boolean") {
    throw new TypeError("allowUnverified must be a boolean");
  }

  const ids = new Set<string>();
  const questions: SelectedQuestion[] = [];

  for (const candidate of candidates) {
    if (typeof candidate.id !== "string" || candidate.id.trim() === "") {
      throw new TypeError("Each question must have a nonempty ID");
    }
    if (ids.has(candidate.id)) {
      throw new Error(`Duplicate question ID: ${candidate.id}`);
    }
    ids.add(candidate.id);

    if (!["approved", "pending", "rejected"].includes(candidate.reviewStatus)) {
      throw new TypeError(`Invalid review status for question ${candidate.id}`);
    }
    if (!["permitted", "unknown", "prohibited"].includes(candidate.rights)) {
      throw new TypeError(
        `Invalid practice rights for question ${candidate.id}`,
      );
    }

    if (candidate.rights !== "permitted") continue;
    if (candidate.reviewStatus === "approved") {
      questions.push({ id: candidate.id, verification: "approved" });
    } else if (candidate.reviewStatus === "pending" && allowUnverified) {
      questions.push({ id: candidate.id, verification: "unverified" });
    }
  }

  return {
    questions,
    containsUnverified: questions.some(
      (question) => question.verification === "unverified",
    ),
  };
}
