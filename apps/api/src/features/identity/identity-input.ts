function containsControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code !== undefined && (code < 32 || code === 127);
  });
}

export function normalizeEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim() : "";
  if (
    Buffer.byteLength(email, "utf8") > 254 ||
    !/^[^\s@]+@[^\s@]+$/u.test(email) ||
    containsControlCharacters(email)
  ) {
    throw new TypeError("Email must have a bounded address format");
  }
  return email;
}

export function normalizeDisplayName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (
    name === "" ||
    Buffer.byteLength(name, "utf8") > 256 ||
    containsControlCharacters(name)
  ) {
    throw new TypeError("Display name must contain 1 to 256 UTF-8 bytes");
  }
  return name;
}
