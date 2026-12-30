import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const cache = new WeakMap<object, string>();

export function digest(value: object): string {
  const cached = cache.get(value);
  if (cached) return cached;
  const text = JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : v,
  );
  const result = bytesToHex(sha256(new TextEncoder().encode(text)));
  cache.set(value, result);
  return result;
}
