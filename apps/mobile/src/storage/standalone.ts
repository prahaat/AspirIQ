import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";
import { createStorageOpener } from "./bootstrap";
import { importSyntheticQuestions } from "./syntheticQuestions";

const DATABASE_NAME = "standalone-practice.db";
const KEY_NAME = "standalone-practice-key-v1";
const KEY_OPTIONS = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const openStandaloneStorage = createStorageOpener({
  async readKey() {
    if (Platform.OS !== "android" && Platform.OS !== "ios") {
      throw new Error("Standalone storage requires Android or iOS");
    }
    return SecureStore.getItemAsync(KEY_NAME, KEY_OPTIONS);
  },
  writeKey: (key) => SecureStore.setItemAsync(KEY_NAME, key, KEY_OPTIONS),
  async generateKey() {
    const bytes = await Crypto.getRandomBytesAsync(32);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  },
  async databaseFilesExist() {
    const exists = (suffix: string) =>
      new File(SQLite.defaultDatabaseDirectory, DATABASE_NAME + suffix).exists;
    return {
      database: exists(""),
      sidecars: ["-wal", "-shm", "-journal"].some(exists),
    };
  },
  openDatabase: () =>
    SQLite.openDatabaseAsync(DATABASE_NAME, { useNewConnection: true }),
});

export async function importSyntheticQuestionsIntoStandaloneStorage(): Promise<void> {
  const database = await openStandaloneStorage();
  importSyntheticQuestions(database);
}
