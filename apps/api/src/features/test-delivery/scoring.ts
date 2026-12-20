/**
 * Server scorer for single-choice tests (backlog TS-3, REQ-003 AC-4).
 * Pure and deterministic: the same snapshot and answers always give the same
 * result. Change `SCORING_VERSION` whenever these rules change; stored
 * results keep the version they were scored with.
 *
 * PLACEHOLDER (REQ-003 open question on rounding): accuracy is correct ÷
 * answered as a whole percent, rounded half up, the same as the web preview.
 * Marks are whole numbers, so scores need no rounding.
 */
export const SCORING_VERSION = "single-choice-v1";

export interface ScoringItem {
  position: number;
  questionVersionId: string;
  sectionCode: string;
  marks: number;
  negativeMarks: number;
  correctOptionId: string;
}

export type Outcome = "correct" | "incorrect" | "skipped";

export interface ItemScore {
  position: number;
  questionVersionId: string;
  selectedOptionId: string | null;
  outcome: Outcome;
  awarded: number;
}

export interface Tally {
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracyPercent: number | null;
}

export interface SectionScore extends Tally {
  sectionCode: string;
}

export interface ScoredAttempt extends Tally {
  scoringVersion: string;
  items: ItemScore[];
  sections: SectionScore[];
}

/** Whole percent, rounded half up, using integers only. */
export function accuracyPercent(
  correct: number,
  answered: number,
): number | null {
  if (answered === 0) return null;
  return Math.floor((correct * 200 + answered) / (answered * 2));
}

type Counts = Omit<Tally, "accuracyPercent">;

function emptyCounts(): Counts {
  return {
    score: 0,
    maxScore: 0,
    correctCount: 0,
    incorrectCount: 0,
    skippedCount: 0,
  };
}

function finish(counts: Counts): Tally {
  return {
    ...counts,
    accuracyPercent: accuracyPercent(
      counts.correctCount,
      counts.correctCount + counts.incorrectCount,
    ),
  };
}

function add(counts: Counts, item: ScoringItem, score: ItemScore): void {
  counts.maxScore += item.marks;
  counts.score += score.awarded;
  if (score.outcome === "correct") counts.correctCount += 1;
  else if (score.outcome === "incorrect") counts.incorrectCount += 1;
  else counts.skippedCount += 1;
}

function award(item: ScoringItem, outcome: Outcome): number {
  if (outcome === "correct") return item.marks;
  // `0 - x` rather than `-x`, which gives -0 when there is no deduction.
  if (outcome === "incorrect") return 0 - item.negativeMarks;
  return 0;
}

export function scoreAttempt(
  items: readonly ScoringItem[],
  answers: ReadonlyMap<string, string | null>,
): ScoredAttempt {
  const total = emptyCounts();
  const sections = new Map<string, Counts>();
  const scored: ItemScore[] = [];
  for (const item of [...items].sort((a, b) => a.position - b.position)) {
    const selected = answers.get(item.questionVersionId) ?? null;
    const outcome: Outcome =
      selected === null
        ? "skipped"
        : selected === item.correctOptionId
          ? "correct"
          : "incorrect";
    const score: ItemScore = {
      position: item.position,
      questionVersionId: item.questionVersionId,
      selectedOptionId: selected,
      outcome,
      awarded: award(item, outcome),
    };
    scored.push(score);
    add(total, item, score);
    let section = sections.get(item.sectionCode);
    if (!section) {
      section = emptyCounts();
      sections.set(item.sectionCode, section);
    }
    add(section, item, score);
  }
  return {
    scoringVersion: SCORING_VERSION,
    ...finish(total),
    items: scored,
    sections: [...sections].map(([sectionCode, counts]) => ({
      sectionCode,
      ...finish(counts),
    })),
  };
}
