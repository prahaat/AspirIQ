interface QuestionDatabase {
  execSync(sql: string): void;
  getFirstSync<T>(sql: string): T | null;
  runSync(sql: string, ...params: (string | number | null)[]): unknown;
}

const source = {
  id: "aspiriq-synthetic-v1",
  title: "AspirIQ synthetic examples",
  attribution: "AspirIQ synthetic examples",
  license: "Project-created synthetic examples",
};

const questions = [
  {
    id: "synthetic-arithmetic-1",
    versionId: "synthetic-arithmetic-1-v1",
    prompt: "What is 2 + 3?",
    options: [
      { id: "a", text: "4" },
      { id: "b", text: "5" },
      { id: "c", text: "6" },
    ],
    answer: "b",
  },
  {
    id: "synthetic-physics-1",
    versionId: "synthetic-physics-1-v1",
    prompt: "Near Earth, which direction does gravity pull a dropped object?",
    options: [
      { id: "a", text: "Toward Earth" },
      { id: "b", text: "Away from Earth" },
    ],
    answer: "a",
  },
] as const;

export function importSyntheticQuestions(database: QuestionDatabase): void {
  database.execSync("PRAGMA foreign_keys = ON");
  const foreignKeys = database.getFirstSync<{ foreign_keys: number }>(
    "PRAGMA foreign_keys",
  );
  if (foreignKeys?.foreign_keys !== 1) {
    throw new Error("Foreign key enforcement is unavailable");
  }

  database.execSync("BEGIN IMMEDIATE");
  try {
    database.execSync(`
      CREATE TABLE IF NOT EXISTS synthetic_sources (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        attribution TEXT NOT NULL,
        license TEXT NOT NULL,
        source_kind TEXT NOT NULL CHECK (source_kind = 'synthetic')
      );
      CREATE TABLE IF NOT EXISTS synthetic_questions (
        id TEXT PRIMARY KEY NOT NULL,
        version_id TEXT UNIQUE NOT NULL,
        source_id TEXT NOT NULL REFERENCES synthetic_sources(id),
        prompt TEXT NOT NULL,
        review_status TEXT NOT NULL CHECK (review_status = 'pending'),
        rights TEXT NOT NULL CHECK (rights = 'permitted')
      );
      CREATE TABLE IF NOT EXISTS synthetic_options (
        version_id TEXT NOT NULL REFERENCES synthetic_questions(version_id),
        option_id TEXT NOT NULL,
        text TEXT NOT NULL,
        position INTEGER NOT NULL,
        PRIMARY KEY (version_id, option_id),
        UNIQUE (version_id, position)
      );
      CREATE TABLE IF NOT EXISTS synthetic_answer_keys (
        version_id TEXT PRIMARY KEY NOT NULL,
        option_id TEXT NOT NULL,
        FOREIGN KEY (version_id, option_id)
          REFERENCES synthetic_options(version_id, option_id)
      );
    `);
    database.runSync(
      "INSERT INTO synthetic_sources (id, title, attribution, license, source_kind) VALUES (?, ?, ?, ?, 'synthetic')",
      source.id,
      source.title,
      source.attribution,
      source.license,
    );
    for (const question of questions) {
      database.runSync(
        "INSERT INTO synthetic_questions (id, version_id, source_id, prompt, review_status, rights) VALUES (?, ?, ?, ?, 'pending', 'permitted')",
        question.id,
        question.versionId,
        source.id,
        question.prompt,
      );
      for (const [position, option] of question.options.entries()) {
        database.runSync(
          "INSERT INTO synthetic_options (version_id, option_id, text, position) VALUES (?, ?, ?, ?)",
          question.versionId,
          option.id,
          option.text,
          position,
        );
      }
      database.runSync(
        "INSERT INTO synthetic_answer_keys (version_id, option_id) VALUES (?, ?)",
        question.versionId,
        question.answer,
      );
    }
    database.execSync("COMMIT");
  } catch (error) {
    try {
      database.execSync("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Failed to import synthetic questions and roll back",
        { cause: rollbackError },
      );
    }
    throw error;
  }
}

export function ensureSyntheticQuestions(database: QuestionDatabase): void {
  const existing = database.getFirstSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'synthetic_questions'",
  );
  if (existing) return;
  importSyntheticQuestions(database);
}
