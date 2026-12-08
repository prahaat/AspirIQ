export type PracticeSubject = "Physics" | "Chemistry" | "Biology";

export interface PracticeQuestion {
  id: string;
  subject: PracticeSubject;
  prompt: string;
  options: readonly { id: string; text: string }[];
  answerId: string;
}

export interface PracticeOutcome {
  questionId: string;
  selectedOptionId: string | null;
  answerId: string;
  correct: boolean;
}

export interface PracticeResult {
  correctCount: number;
  answeredCount: number;
  skippedCount: number;
  accuracyPercent: number | null;
  outcomes: readonly PracticeOutcome[];
}

export const SAMPLE_QUESTIONS: readonly PracticeQuestion[] = [
  {
    id: "sample-physics-speed",
    subject: "Physics",
    prompt:
      "A model cart travels 12 metres in 3 seconds at a steady speed. What is its speed?",
    options: [
      { id: "a", text: "3 m/s" },
      { id: "b", text: "4 m/s" },
      { id: "c", text: "9 m/s" },
      { id: "d", text: "36 m/s" },
    ],
    answerId: "b",
  },
  {
    id: "sample-chemistry-oxygen",
    subject: "Chemistry",
    prompt:
      "One molecule of oxygen gas is written O₂. How many oxygen atoms does it contain?",
    options: [
      { id: "a", text: "One" },
      { id: "b", text: "Two" },
      { id: "c", text: "Three" },
      { id: "d", text: "Four" },
    ],
    answerId: "b",
  },
  {
    id: "sample-biology-photosynthesis",
    subject: "Biology",
    prompt:
      "Which cell structure is the main site of photosynthesis in a plant cell?",
    options: [
      { id: "a", text: "Chloroplast" },
      { id: "b", text: "Ribosome" },
      { id: "c", text: "Lysosome" },
      { id: "d", text: "Nucleus" },
    ],
    answerId: "a",
  },
  {
    id: "sample-biology-heredity",
    subject: "Biology",
    prompt:
      "Which molecule stores hereditary information in most living organisms?",
    options: [
      { id: "a", text: "Cellulose" },
      { id: "b", text: "Starch" },
      { id: "c", text: "DNA" },
      { id: "d", text: "Chlorophyll" },
    ],
    answerId: "c",
  },
];

export function getPracticeQuestions(
  subject: PracticeSubject | "All subjects",
): readonly PracticeQuestion[] {
  if (subject === "All subjects") return SAMPLE_QUESTIONS;
  return SAMPLE_QUESTIONS.filter((question) => question.subject === subject);
}

export function scoreSamplePractice(
  questions: readonly PracticeQuestion[],
  responses: Readonly<Record<string, string | null | undefined>>,
): PracticeResult {
  if (questions.length === 0) {
    throw new Error("A sample practice session must contain questions");
  }

  const questionIds = new Set<string>();
  const outcomes = questions.map((question) => {
    if (questionIds.has(question.id)) {
      throw new Error(`Duplicate question ID: ${question.id}`);
    }
    questionIds.add(question.id);

    const optionIds = new Set(question.options.map((option) => option.id));
    if (
      optionIds.size < 2 ||
      optionIds.size !== question.options.length ||
      !optionIds.has(question.answerId)
    ) {
      throw new Error(`Invalid options or answer for question ${question.id}`);
    }

    const selectedOptionId = responses[question.id] ?? null;
    if (selectedOptionId !== null && !optionIds.has(selectedOptionId)) {
      throw new Error(`Invalid response for question ${question.id}`);
    }

    return {
      questionId: question.id,
      selectedOptionId,
      answerId: question.answerId,
      correct: selectedOptionId === question.answerId,
    };
  });

  if (Object.keys(responses).some((questionId) => !questionIds.has(questionId))) {
    throw new Error("Responses contain a question outside this sample session");
  }

  const answeredCount = outcomes.filter(
    (outcome) => outcome.selectedOptionId !== null,
  ).length;
  const correctCount = outcomes.filter((outcome) => outcome.correct).length;

  return {
    correctCount,
    answeredCount,
    skippedCount: questions.length - answeredCount,
    accuracyPercent:
      answeredCount === 0
        ? null
        : Math.round((correctCount / answeredCount) * 100),
    outcomes,
  };
}
