import {
  createStandaloneTestSnapshot,
  type SingleChoiceCandidate,
  type StandaloneResponse,
  type StandaloneResult,
  type StandaloneTestSnapshot,
} from "./scoring.ts";

export interface LocalPracticeDatabase {
  execSync(sql: string): void;
  getFirstSync<T>(sql: string, ...params: (string | number | null)[]): T | null;
  getAllSync<T>(sql: string, ...params: (string | number | null)[]): T[];
  runSync(sql: string, ...params: (string | number | null)[]): unknown;
}

export interface LocalPracticeQuestion extends SingleChoiceCandidate {
  prompt: string;
  options: readonly { id: string; text: string }[];
  sourceTitle: string;
}

export interface PracticeAttemptRecord {
  id: string;
  createdAt: string;
  snapshot: StandaloneTestSnapshot;
  responses: readonly StandaloneResponse[];
  result: StandaloneResult;
}

export interface PracticeHistoryItem {
  id: string;
  createdAt: string;
  questionCount: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  containsUnverified: boolean;
}

interface QuestionRow {
  id: string;
  versionId: string;
  prompt: string;
  reviewStatus: SingleChoiceCandidate["reviewStatus"];
  rights: SingleChoiceCandidate["rights"];
  correctOptionId: string;
  sourceTitle: string;
}

interface OptionRow {
  optionId: string;
  text: string;
}

function ensureAttemptTable(database: LocalPracticeDatabase): void {
  database.execSync(`
    CREATE TABLE IF NOT EXISTS standalone_practice_attempts (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      responses_json TEXT NOT NULL,
      result_json TEXT NOT NULL,
      question_count INTEGER NOT NULL CHECK (question_count > 0),
      correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
      incorrect_count INTEGER NOT NULL CHECK (incorrect_count >= 0),
      skipped_count INTEGER NOT NULL CHECK (skipped_count >= 0),
      contains_unverified INTEGER NOT NULL CHECK (contains_unverified IN (0, 1))
    );
  `);
}

export function loadLocalPracticeQuestions(
  database: LocalPracticeDatabase,
): LocalPracticeQuestion[] {
  const rows = database.getAllSync<QuestionRow>(`
    SELECT q.id, q.version_id AS versionId, q.prompt,
           q.review_status AS reviewStatus, q.rights,
           k.option_id AS correctOptionId, s.title AS sourceTitle
    FROM synthetic_questions q
    JOIN synthetic_sources s ON s.id = q.source_id
    JOIN synthetic_answer_keys k ON k.version_id = q.version_id
    ORDER BY q.id
  `);

  return rows.map((row) => {
    const options = database.getAllSync<OptionRow>(
      `SELECT option_id AS optionId, text
       FROM synthetic_options
       WHERE version_id = ?
       ORDER BY position`,
      row.versionId,
    );
    if (options.length < 2) {
      throw new Error(`Question ${row.id} does not have enough options`);
    }

    return {
      ...row,
      options: options.map((option) => ({
        id: option.optionId,
        text: option.text,
      })),
      optionIds: options.map((option) => option.optionId),
      correctUnits: 1,
      incorrectPenaltyUnits: 0,
    };
  });
}

export function createLocalPracticeSnapshot(
  questions: readonly LocalPracticeQuestion[],
  allowUnverified: boolean,
): StandaloneTestSnapshot {
  return createStandaloneTestSnapshot(questions, 1, allowUnverified);
}

export function saveLocalPracticeAttempt(
  database: LocalPracticeDatabase,
  attempt: PracticeAttemptRecord,
): void {
  if (attempt.id.trim() === "") {
    throw new TypeError("Attempt ID must be a nonempty string");
  }
  if (!Number.isFinite(Date.parse(attempt.createdAt))) {
    throw new TypeError("Attempt creation time must be a valid date");
  }
  if (attempt.snapshot.questions.length !== attempt.result.questions.length) {
    throw new Error("Attempt snapshot and result question counts differ");
  }

  ensureAttemptTable(database);
  database.execSync("BEGIN IMMEDIATE");
  try {
    database.runSync(
      `INSERT INTO standalone_practice_attempts
         (id, created_at, snapshot_json, responses_json, result_json,
          question_count, correct_count, incorrect_count, skipped_count,
          contains_unverified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      attempt.id,
      attempt.createdAt,
      JSON.stringify(attempt.snapshot),
      JSON.stringify(attempt.responses),
      JSON.stringify(attempt.result),
      attempt.result.questions.length,
      attempt.result.correctCount,
      attempt.result.incorrectCount,
      attempt.result.skippedCount,
      attempt.result.containsUnverified ? 1 : 0,
    );
    database.execSync("COMMIT");
  } catch (error) {
    try {
      database.execSync("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Failed to save and roll back local practice attempt",
        { cause: rollbackError },
      );
    }
    throw error;
  }
}

export function loadLocalPracticeHistory(
  database: LocalPracticeDatabase,
  limit = 5,
): PracticeHistoryItem[] {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new TypeError("Practice history limit must be between 1 and 50");
  }
  ensureAttemptTable(database);
  return database
    .getAllSync<{
      id: string;
      createdAt: string;
      questionCount: number;
      correctCount: number;
      incorrectCount: number;
      skippedCount: number;
      containsUnverified: number;
    }>(
      `SELECT id, created_at AS createdAt, question_count AS questionCount,
            correct_count AS correctCount, incorrect_count AS incorrectCount,
            skipped_count AS skippedCount,
            contains_unverified AS containsUnverified
     FROM standalone_practice_attempts
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
      limit,
    )
    .map((item) => ({
      ...item,
      containsUnverified: item.containsUnverified === 1,
    }));
}
