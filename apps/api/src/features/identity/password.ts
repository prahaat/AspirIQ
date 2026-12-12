import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";

const COST = 32_768;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const SALT_LENGTH = 16;
const KEY_LENGTH = 64;
export const MAX_PASSWORD_BYTES = 1_024;
const MAX_MEMORY = 64 * 1024 * 1024;
const DUMMY_HASH =
  "scrypt$32768$8$1$XtTSeMum_LyMzpXBsxQzXg$bQZ81EPBWuJLKzsJhnTUH-GYdSGthQBQ9trK7fYFcIYZxGjSAOkh1oZjZtGXonw8ch8yT-2a_GL17ot-qLDVAQ";

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: COST,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: MAX_MEMORY,
      },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

function validatePassword(password: string): void {
  if (
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") === 0 ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    throw new TypeError("Password must contain 1 to 1024 UTF-8 bytes");
  }
}

export async function hashPassword(password: string): Promise<string> {
  validatePassword(password);
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt);
  return [
    "scrypt",
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

function parseHash(encoded: string): { salt: Buffer; key: Buffer } | null {
  if (typeof encoded !== "string") return null;
  const parts = encoded.split("$");
  if (
    parts.length !== 6 ||
    parts[0] !== "scrypt" ||
    parts[1] !== String(COST) ||
    parts[2] !== String(BLOCK_SIZE) ||
    parts[3] !== String(PARALLELIZATION)
  ) {
    return null;
  }
  const saltPart = parts[4];
  const keyPart = parts[5];
  if (saltPart === undefined || keyPart === undefined) return null;
  const salt = Buffer.from(saltPart, "base64url");
  const key = Buffer.from(keyPart, "base64url");
  if (
    salt.length !== SALT_LENGTH ||
    key.length !== KEY_LENGTH ||
    salt.toString("base64url") !== saltPart ||
    key.toString("base64url") !== keyPart
  ) {
    return null;
  }
  return { salt, key };
}

export async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  if (
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    return false;
  }
  const hash = parseHash(encoded);
  if (!hash) return false;
  const actual = await deriveKey(password, hash.salt);
  return timingSafeEqual(actual, hash.key);
}

export async function verifyPasswordWithDummy(
  password: string,
  encoded: string | null,
): Promise<boolean> {
  if (
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    return false;
  }
  const hash = encoded === null ? null : parseHash(encoded);
  const candidate = hash ?? parseHash(DUMMY_HASH);
  if (!candidate) throw new Error("Dummy password hash is invalid");
  const actual = await deriveKey(password, candidate.salt);
  const matches = timingSafeEqual(actual, candidate.key);
  return hash !== null && matches;
}
