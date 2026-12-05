export interface StorageDatabase {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
  closeAsync(): Promise<void>;
}

export interface StorageDependencies<T extends StorageDatabase> {
  readKey(): Promise<string | null>;
  writeKey(key: string): Promise<void>;
  generateKey(): Promise<string>;
  databaseFilesExist(): Promise<{ database: boolean; sidecars: boolean }>;
  openDatabase(): Promise<T>;
}

const KEY_FORMAT = /^[0-9a-f]{64}$/;

export function createStorageOpener<T extends StorageDatabase>(
  dependencies: StorageDependencies<T>,
): () => Promise<T> {
  let opening: Promise<T> | undefined;

  async function initialize(): Promise<T> {
    const key = await dependencies.readKey();
    const files = await dependencies.databaseFilesExist();
    if (key === null && (files.database || files.sidecars)) {
      throw new Error(
        "Local database exists but its encryption key is missing",
      );
    }
    if (key !== null && !files.database) {
      throw new Error(
        "Local encryption key exists but the database is missing",
      );
    }

    const newDatabase = key === null;
    const databaseKey = key ?? (await dependencies.generateKey());
    if (!KEY_FORMAT.test(databaseKey)) {
      throw new Error("Invalid local database encryption key");
    }
    if (newDatabase) {
      await dependencies.writeKey(databaseKey);
    }

    const database = await dependencies.openDatabase();
    try {
      const cipher = await database.getFirstAsync<{ cipher_version: string }>(
        "PRAGMA cipher_version",
      );
      if (!cipher?.cipher_version) {
        throw new Error("SQLCipher is unavailable in this app build");
      }
      await database.execAsync(`PRAGMA key = '${databaseKey}'`);
      if (newDatabase) {
        await database.execAsync(
          "BEGIN IMMEDIATE; CREATE TABLE storage_metadata (id INTEGER PRIMARY KEY CHECK (id = 1), format_version INTEGER NOT NULL); INSERT INTO storage_metadata VALUES (1, 1); COMMIT;",
        );
      } else {
        const metadata = await database.getFirstAsync<{
          format_version: number;
        }>("SELECT format_version FROM storage_metadata WHERE id = 1");
        if (metadata?.format_version !== 1) {
          throw new Error("Unsupported or incomplete local database");
        }
      }
      return database;
    } catch (error) {
      try {
        await database.closeAsync();
      } catch (closeError) {
        throw new AggregateError(
          [error, closeError],
          "Failed to initialize and close the local database",
          { cause: closeError },
        );
      }
      throw error;
    }
  }

  return () => {
    if (!opening) {
      opening = initialize().catch((error: unknown) => {
        opening = undefined;
        throw error;
      });
    }
    return opening;
  };
}
