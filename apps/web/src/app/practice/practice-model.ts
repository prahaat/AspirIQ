export type PracticeSubject = "Physics" | "Chemistry" | "Biology";

interface PracticeQuestionBase {
  id: string;
  subject: PracticeSubject;
  topic: string;
  prompt: string;
  explanation: string;
}

interface ChoiceQuestionBase extends PracticeQuestionBase {
  options: readonly { id: string; text: string }[];
}

export interface SingleChoiceQuestion extends ChoiceQuestionBase {
  type: "single-choice";
  answerId: string;
}

export interface AssertionReasonQuestion extends ChoiceQuestionBase {
  type: "assertion-reason";
  assertion: string;
  reason: string;
  answerId: string;
}

export interface MultiCorrectQuestion extends ChoiceQuestionBase {
  type: "multi-correct";
  answerIds: readonly string[];
}

export interface NumericalQuestion extends PracticeQuestionBase {
  type: "numerical";
  answerValue: number;
  unit: string;
}

export type PracticeQuestion =
  | SingleChoiceQuestion
  | AssertionReasonQuestion
  | MultiCorrectQuestion
  | NumericalQuestion;
export type PracticeResponse = string | readonly string[] | null;

export interface PracticeOutcome {
  questionId: string;
  selectedOptionIds: readonly string[];
  answerIds: readonly string[];
  numericResponse: number | null;
  correct: boolean;
}

export interface PracticeBreakdownMetrics {
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracyPercent: number | null;
}

export interface PracticeSubjectBreakdown extends PracticeBreakdownMetrics {
  subject: PracticeSubject;
}

export interface PracticeTopicBreakdown extends PracticeBreakdownMetrics {
  subject: PracticeSubject;
  topic: string;
}

export interface PracticeResult {
  correctCount: number;
  answeredCount: number;
  skippedCount: number;
  accuracyPercent: number | null;
  outcomes: readonly PracticeOutcome[];
  subjectBreakdown: readonly PracticeSubjectBreakdown[];
  topicBreakdown: readonly PracticeTopicBreakdown[];
}

export const SAMPLE_QUESTIONS: readonly PracticeQuestion[] = [
  {
    id: "sample-physics-speed",
    type: "single-choice",
    subject: "Physics",
    topic: "Motion and forces",
    prompt:
      "A model cart travels 12 metres in 3 seconds at a steady speed. What is its speed?",
    explanation: "Speed is distance divided by time: 12 m ÷ 3 s = 4 m/s.",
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
    type: "single-choice",
    subject: "Chemistry",
    topic: "Atoms and elements",
    prompt:
      "One molecule of oxygen gas is written O₂. How many oxygen atoms does it contain?",
    explanation: "The subscript 2 in O₂ indicates two oxygen atoms in each molecule.",
    options: [
      { id: "a", text: "One" },
      { id: "b", text: "Two" },
      { id: "c", text: "Three" },
      { id: "d", text: "Four" },
    ],
    answerId: "b",
  },
  {
    id: "sample-chemistry-noble-gases",
    type: "multi-correct",
    subject: "Chemistry",
    topic: "Atoms and elements",
    prompt: "Which of these are noble gases at room temperature?",
    explanation:
      "Helium and neon are noble gases. Nitrogen is not a noble gas, and sodium is a metal.",
    options: [
      { id: "a", text: "Helium" },
      { id: "b", text: "Nitrogen" },
      { id: "c", text: "Neon" },
      { id: "d", text: "Sodium" },
    ],
    answerIds: ["a", "c"],
  },
  {
    id: "sample-biology-photosynthesis",
    type: "single-choice",
    subject: "Biology",
    topic: "Cell biology",
    prompt:
      "Which cell structure is the main site of photosynthesis in a plant cell?",
    explanation:
      "Chloroplasts contain chlorophyll and are the main site of photosynthesis in plant cells.",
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
    type: "single-choice",
    subject: "Biology",
    topic: "Genetics",
    prompt:
      "Which molecule stores hereditary information in most living organisms?",
    explanation:
      "DNA stores hereditary information in most living organisms.",
    options: [
      { id: "a", text: "Cellulose" },
      { id: "b", text: "Starch" },
      { id: "c", text: "DNA" },
      { id: "d", text: "Chlorophyll" },
    ],
    answerId: "c",
  },
  {
    id: "sample-physics-sound-vacuum",
    type: "assertion-reason",
    subject: "Physics",
    topic: "Waves",
    prompt: "Select the relationship that best explains these statements.",
    assertion:
      "Sound cannot travel through a vacuum.",
    reason: "Sound requires a material medium to propagate.",
    explanation:
      "Sound needs particles in a medium to transmit vibrations, so it cannot travel through a vacuum.",
    options: [
      {
        id: "a",
        text: "Both are true, and the Reason correctly explains the Assertion.",
      },
      {
        id: "b",
        text: "Both are true, but the Reason does not explain the Assertion.",
      },
      {
        id: "c",
        text: "The Assertion is true, but the Reason is false.",
      },
      {
        id: "d",
        text: "The Assertion is false, but the Reason is true.",
      },
    ],
    answerId: "a",
  },
  {
    id: "sample-physics-force",
    type: "numerical",
    subject: "Physics",
    topic: "Motion and forces",
    prompt:
      "A sample object with mass 2 kg accelerates at 3 m/s². What is the net force?",
    explanation: "Newton's second law gives force = mass × acceleration: 2 kg × 3 m/s² = 6 N.",
    answerValue: 6,
    unit: "N",
  },
];

export function getPracticeQuestions(
  subject: PracticeSubject | "All subjects",
): readonly PracticeQuestion[] {
  if (subject === "All subjects") return SAMPLE_QUESTIONS;
  return SAMPLE_QUESTIONS.filter((question) => question.subject === subject);
}

export function hasPracticeResponse(
  response: PracticeResponse | undefined,
): boolean {
  return (
    (typeof response === "string" && response.trim().length > 0) ||
    (Array.isArray(response) && response.length > 0)
  );
}

export function getSampleRetryQuestions(
  questions: readonly PracticeQuestion[],
  result: PracticeResult,
): { incorrect: readonly PracticeQuestion[]; skipped: readonly PracticeQuestion[] } {
  if (
    questions.length !== result.outcomes.length ||
    questions.some((question, index) => question.id !== result.outcomes[index].questionId)
  ) {
    throw new Error("Sample questions do not match the result");
  }

  const incorrect: PracticeQuestion[] = [];
  const skipped: PracticeQuestion[] = [];
  questions.forEach((question, index) => {
    const outcome = result.outcomes[index];
    if (outcome.correct) return;
    if (outcome.selectedOptionIds.length > 0 || outcome.numericResponse !== null) {
      incorrect.push(question);
    } else {
      skipped.push(question);
    }
  });
  return { incorrect, skipped };
}

type BreakdownCounts = Omit<PracticeBreakdownMetrics, "accuracyPercent">;

function addOutcome(counts: BreakdownCounts, outcome: PracticeOutcome): void {
  if (outcome.correct) {
    counts.correctCount += 1;
  } else if (
    outcome.selectedOptionIds.length > 0 ||
    outcome.numericResponse !== null
  ) {
    counts.incorrectCount += 1;
  } else {
    counts.skippedCount += 1;
  }
}

function breakdownMetrics(counts: BreakdownCounts): PracticeBreakdownMetrics {
  const answered = counts.correctCount + counts.incorrectCount;
  return {
    ...counts,
    accuracyPercent:
      answered === 0 ? null : Math.round((counts.correctCount / answered) * 100),
  };
}

export function scoreSamplePractice(
  questions: readonly PracticeQuestion[],
  responses: Readonly<Record<string, PracticeResponse | undefined>>,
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

    if (!question.topic.trim()) {
      throw new Error(`Invalid topic for question ${question.id}`);
    }
    if (!question.explanation.trim()) {
      throw new Error(`Invalid explanation for question ${question.id}`);
    }

    const response = responses[question.id] ?? null;
    if (question.type === "numerical") {
      if (!Number.isFinite(question.answerValue) || !question.unit.trim()) {
        throw new Error(`Invalid answer for question ${question.id}`);
      }

      let numericResponse: number | null = null;
      if (response !== null && !(typeof response === "string" && !response.trim())) {
        if (
          typeof response !== "string" ||
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(response.trim())
        ) {
          throw new Error(`Invalid response for question ${question.id}`);
        }

        numericResponse = Number(response);
        if (!Number.isFinite(numericResponse)) {
          throw new Error(`Invalid response for question ${question.id}`);
        }
      }

      return {
        questionId: question.id,
        selectedOptionIds: [],
        answerIds: [],
        numericResponse,
        correct: numericResponse === question.answerValue,
      };
    }

    const optionIds = new Set(question.options.map((option) => option.id));
    const answerIds =
      question.type === "multi-correct"
        ? question.answerIds
        : [question.answerId];
    const answerIdSet = new Set(answerIds);
    const minimumAnswers = question.type === "multi-correct" ? 2 : 1;
    if (
      optionIds.size < 2 ||
      optionIds.size !== question.options.length ||
      answerIds.length < minimumAnswers ||
      answerIdSet.size !== answerIds.length ||
      answerIds.some((answerId) => !optionIds.has(answerId)) ||
      (question.type === "assertion-reason" &&
        (!question.assertion.trim() || !question.reason.trim()))
    ) {
      throw new Error(`Invalid options or answer for question ${question.id}`);
    }

    let selectedOptionIds: readonly string[];
    if (question.type !== "multi-correct") {
      if (response !== null && typeof response !== "string") {
        throw new Error(`Invalid response for question ${question.id}`);
      }
      selectedOptionIds = typeof response === "string" ? [response] : [];
    } else {
      if (response !== null && !Array.isArray(response)) {
        throw new Error(`Invalid response for question ${question.id}`);
      }
      selectedOptionIds = Array.isArray(response) ? [...response] : [];
    }

    const selectedOptionIdSet = new Set(selectedOptionIds);
    if (
      selectedOptionIdSet.size !== selectedOptionIds.length ||
      selectedOptionIds.some((optionId) => !optionIds.has(optionId))
    ) {
      throw new Error(`Invalid response for question ${question.id}`);
    }

    return {
      questionId: question.id,
      selectedOptionIds,
      answerIds,
      numericResponse: null,
      correct:
        selectedOptionIdSet.size === answerIdSet.size &&
        [...answerIdSet].every((answerId) => selectedOptionIdSet.has(answerId)),
    };
  });

  if (Object.keys(responses).some((questionId) => !questionIds.has(questionId))) {
    throw new Error("Responses contain a question outside this sample session");
  }

  const answeredCount = outcomes.filter(
    (outcome) =>
      outcome.selectedOptionIds.length > 0 || outcome.numericResponse !== null,
  ).length;
  const correctCount = outcomes.filter((outcome) => outcome.correct).length;
  const subjectCounts = new Map<PracticeSubject, BreakdownCounts>();
  const topicCounts = new Map<PracticeSubject, Map<string, BreakdownCounts>>();

  questions.forEach((question, index) => {
    let counts = subjectCounts.get(question.subject);
    if (!counts) {
      counts = { correctCount: 0, incorrectCount: 0, skippedCount: 0 };
      subjectCounts.set(question.subject, counts);
    }

    let subjectTopics = topicCounts.get(question.subject);
    if (!subjectTopics) {
      subjectTopics = new Map();
      topicCounts.set(question.subject, subjectTopics);
    }

    let topicCount = subjectTopics.get(question.topic);
    if (!topicCount) {
      topicCount = { correctCount: 0, incorrectCount: 0, skippedCount: 0 };
      subjectTopics.set(question.topic, topicCount);
    }

    addOutcome(counts, outcomes[index]);
    addOutcome(topicCount, outcomes[index]);
  });

  const subjectBreakdown = Array.from(subjectCounts, ([subject, counts]) => ({
    subject,
    ...breakdownMetrics(counts),
  }));
  const topicBreakdown = Array.from(topicCounts, ([subject, topics]) =>
    Array.from(topics, ([topic, counts]) => ({
      subject,
      topic,
      ...breakdownMetrics(counts),
    })),
  ).flat();

  return {
    correctCount,
    answeredCount,
    skippedCount: questions.length - answeredCount,
    accuracyPercent:
      answeredCount === 0
        ? null
        : Math.round((correctCount / answeredCount) * 100),
    outcomes,
    subjectBreakdown,
    topicBreakdown,
  };
}
