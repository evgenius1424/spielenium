export const CODE_LENGTH = 6;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function createCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(
    bytes,
    (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length],
  ).join("");
}

export function normalizeCode(input: string): string {
  return Array.from(input.toUpperCase())
    .filter((char) => CODE_ALPHABET.includes(char))
    .join("")
    .slice(0, CODE_LENGTH);
}

export function isCode(input: string): boolean {
  return input.length === CODE_LENGTH && normalizeCode(input) === input;
}

export function createId(): string {
  return crypto.randomUUID().slice(0, 13);
}

export async function hashBlob(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await blob.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
