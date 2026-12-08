export interface SampleAttemptSummary {
  questionCount: number;
  answeredCount: number;
  correctCount: number;
}

export interface SampleDashboardSummary {
  attemptsCompleted: number;
  questionsAnswered: number;
  correctAnswers: number;
  accuracyPercent: number | null;
}

export function summarizeSampleAttempts(
  attempts: readonly SampleAttemptSummary[],
): SampleDashboardSummary {
  let questionsAnswered = 0;
  let correctAnswers = 0;

  for (const attempt of attempts) {
    if (
      !Number.isSafeInteger(attempt.questionCount) ||
      attempt.questionCount <= 0 ||
      !Number.isSafeInteger(attempt.answeredCount) ||
      attempt.answeredCount < 0 ||
      attempt.answeredCount > attempt.questionCount ||
      !Number.isSafeInteger(attempt.correctCount) ||
      attempt.correctCount < 0 ||
      attempt.correctCount > attempt.answeredCount
    ) {
      throw new RangeError("Invalid sample attempt summary");
    }

    questionsAnswered += attempt.answeredCount;
    correctAnswers += attempt.correctCount;
  }

  return {
    attemptsCompleted: attempts.length,
    questionsAnswered,
    correctAnswers,
    accuracyPercent:
      questionsAnswered === 0
        ? null
        : Math.round((correctAnswers / questionsAnswered) * 100),
  };
}
