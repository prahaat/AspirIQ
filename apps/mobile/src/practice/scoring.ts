import {
  selectPracticeQuestions,
  type PracticeCandidate,
  type SelectedQuestion,
} from "./eligibility.ts";

const SCORING_VERSION = "standalone-single-choice-v1";

export interface SingleChoiceCandidate extends PracticeCandidate {
  versionId: string;
  optionIds: readonly string[];
  correctOptionId: string;
  correctUnits: number;
  incorrectPenaltyUnits: number;
}

export interface SingleChoiceSnapshot extends SelectedQuestion {
  versionId: string;
  optionIds: readonly string[];
  correctOptionId: string;
  correctUnits: number;
  incorrectPenaltyUnits: number;
}

export interface StandaloneTestSnapshot {
  scoringVersion: typeof SCORING_VERSION;
  unitsPerMark: number;
  questions: readonly SingleChoiceSnapshot[];
}

export interface StandaloneResponse {
  questionId: string;
  optionId: string | null;
}

export interface StandaloneResult {
  authority: "unofficial";
  scoringVersion: typeof SCORING_VERSION;
  unitsPerMark: number;
  containsUnverified: boolean;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracy: { correct: number; answered: number } | null;
  positiveUnits: number;
  penaltyUnits: number;
  scoreUnits: number;
  questions: readonly {
    questionId: string;
    verification: SelectedQuestion["verification"];
    outcome: "correct" | "incorrect" | "skipped";
    scoreUnits: number;
  }[];
}

function requireId(
  value: unknown,
  description: string,
): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${description} must be a nonempty string`);
  }
}

function validateQuestion(question: SingleChoiceSnapshot): void {
  requireId(question.id, "Question ID");
  requireId(question.versionId, "Question version ID");
  if (
    question.verification !== "approved" &&
    question.verification !== "unverified"
  ) {
    throw new TypeError(`Invalid verification for question ${question.id}`);
  }
  if (!Array.isArray(question.optionIds) || question.optionIds.length < 2) {
    throw new TypeError(`Question ${question.id} needs at least two options`);
  }
  const options = new Set<string>();
  for (const option of question.optionIds) {
    requireId(option, "Option ID");
    if (options.has(option)) {
      throw new Error(`Duplicate option ID for question ${question.id}`);
    }
    options.add(option);
  }
  if (!options.has(question.correctOptionId)) {
    throw new Error(`Answer key is not an option for question ${question.id}`);
  }
  if (
    !Number.isSafeInteger(question.correctUnits) ||
    question.correctUnits <= 0
  ) {
    throw new TypeError(`Invalid correct units for question ${question.id}`);
  }
  if (
    !Number.isSafeInteger(question.incorrectPenaltyUnits) ||
    question.incorrectPenaltyUnits < 0
  ) {
    throw new TypeError(`Invalid penalty units for question ${question.id}`);
  }
}

function validateUnitsPerMark(unitsPerMark: number): void {
  if (!Number.isSafeInteger(unitsPerMark) || unitsPerMark <= 0) {
    throw new TypeError("Units per mark must be a positive safe integer");
  }
}

export function createStandaloneTestSnapshot(
  candidates: readonly SingleChoiceCandidate[],
  unitsPerMark: number,
  allowUnverified = false,
): StandaloneTestSnapshot {
  validateUnitsPerMark(unitsPerMark);
  const selection = selectPracticeQuestions(candidates, allowUnverified);
  if (selection.questions.length === 0) {
    throw new Error("No eligible questions for standalone practice");
  }
  const candidatesById = new Map(
    candidates.map((candidate) => [candidate.id, candidate]),
  );
  const questions = selection.questions.map((selected) => {
    const candidate = candidatesById.get(selected.id);
    if (!candidate) {
      throw new Error(`Selected question ${selected.id} is missing`);
    }
    const question: SingleChoiceSnapshot = {
      ...selected,
      versionId: candidate.versionId,
      optionIds: candidate.optionIds,
      correctOptionId: candidate.correctOptionId,
      correctUnits: candidate.correctUnits,
      incorrectPenaltyUnits: candidate.incorrectPenaltyUnits,
    };
    validateQuestion(question);
    return Object.freeze({
      ...question,
      optionIds: Object.freeze([...question.optionIds]),
    });
  });
  return Object.freeze({
    scoringVersion: SCORING_VERSION,
    unitsPerMark,
    questions: Object.freeze(questions),
  });
}

export function scoreStandaloneAttempt(
  snapshot: StandaloneTestSnapshot,
  responses: readonly StandaloneResponse[],
): StandaloneResult {
  if (snapshot.scoringVersion !== SCORING_VERSION) {
    throw new Error("Unsupported standalone scoring version");
  }
  validateUnitsPerMark(snapshot.unitsPerMark);
  if (!Array.isArray(snapshot.questions) || snapshot.questions.length === 0) {
    throw new Error("A standalone test must contain questions");
  }

  const questionsById = new Map<string, SingleChoiceSnapshot>();
  for (const question of snapshot.questions) {
    validateQuestion(question);
    if (questionsById.has(question.id)) {
      throw new Error(`Duplicate question ID: ${question.id}`);
    }
    questionsById.set(question.id, question);
  }

  const responsesById = new Map<string, string | null>();
  for (const response of responses) {
    const question = questionsById.get(response.questionId);
    if (!question) {
      throw new Error(`Response references an unknown question`);
    }
    if (responsesById.has(response.questionId)) {
      throw new Error(`Duplicate response for question ${response.questionId}`);
    }
    if (
      response.optionId !== null &&
      !question.optionIds.includes(response.optionId)
    ) {
      throw new Error(`Invalid response for question ${question.id}`);
    }
    responsesById.set(response.questionId, response.optionId);
  }
  if (responsesById.size !== questionsById.size) {
    throw new Error("Each question requires a response or explicit skip");
  }

  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;
  let positiveUnits = 0;
  let penaltyUnits = 0;
  const results: StandaloneResult["questions"][number][] = [];
  for (const question of snapshot.questions) {
    const answer = responsesById.get(question.id);
    let outcome: "correct" | "incorrect" | "skipped";
    let scoreUnits: number;
    if (answer === null) {
      outcome = "skipped";
      scoreUnits = 0;
      skippedCount++;
    } else if (answer === question.correctOptionId) {
      outcome = "correct";
      scoreUnits = question.correctUnits;
      correctCount++;
      positiveUnits += question.correctUnits;
    } else {
      outcome = "incorrect";
      scoreUnits =
        question.incorrectPenaltyUnits === 0
          ? 0
          : -question.incorrectPenaltyUnits;
      incorrectCount++;
      penaltyUnits += question.incorrectPenaltyUnits;
    }
    if (
      !Number.isSafeInteger(positiveUnits) ||
      !Number.isSafeInteger(penaltyUnits)
    ) {
      throw new RangeError("Standalone score exceeds safe integer precision");
    }
    results.push({
      questionId: question.id,
      verification: question.verification,
      outcome,
      scoreUnits,
    });
  }
  const scoreUnits = positiveUnits - penaltyUnits;
  if (!Number.isSafeInteger(scoreUnits)) {
    throw new RangeError("Standalone score exceeds safe integer precision");
  }
  return {
    authority: "unofficial",
    scoringVersion: SCORING_VERSION,
    unitsPerMark: snapshot.unitsPerMark,
    containsUnverified: snapshot.questions.some(
      (question) => question.verification === "unverified",
    ),
    correctCount,
    incorrectCount,
    skippedCount,
    accuracy:
      correctCount + incorrectCount === 0
        ? null
        : { correct: correctCount, answered: correctCount + incorrectCount },
    positiveUnits,
    penaltyUnits,
    scoreUnits,
    questions: results,
  };
}
