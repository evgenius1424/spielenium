import type { Item } from "../core/types";
import { fold } from "./filter";

export const MAX_KEYS = 45;
export const KEYS_PER_ROW = 10;

export type Keyboard = { name: string; rows: string[][] };

const LATIN = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const LATIN_GERMAN = ["qwertzuiop", "asdfghjkl", "yxcvbnm"];
const CYRILLIC = ["йцукенгшщзх", "фывапролджэ", "ячсмитьбюъ"];
const DIGITS = "1234567890";

export function keyboardsFor(items: Item[], language: string): Keyboard[] {
  const used = new Set(
    items.flatMap((item) =>
      Array.from(fold(item.label)).filter((char) => /[\p{L}\p{N}]/u.test(char)),
    ),
  );
  const digits = [...DIGITS].some((digit) => used.has(digit))
    ? [[...DIGITS]]
    : [];
  const latin = language.startsWith("de") ? LATIN_GERMAN : LATIN;
  const layouts = [
    { name: "ABC", pattern: /\p{Script=Latin}/u, rows: latin },
    { name: "АБВ", pattern: /\p{Script=Cyrillic}/u, rows: CYRILLIC },
  ]
    .map(({ name, pattern, rows }) => ({
      name,
      rows,
      letters: take(used, pattern),
    }))
    .filter(({ letters }) => letters.length > 0)
    .sort((a, b) => b.letters.length - a.letters.length)
    .map(({ name, rows, letters }) => {
      const covered = new Set(fold(rows.join("")));
      const extra = letters.filter((letter) => !covered.has(letter)).sort();
      return {
        name,
        rows: [...digits, ...rows.map((row) => [...row]), ...chunk(extra)],
      };
    });

  const others = take(used, /[^\p{Script=Latin}\p{Script=Cyrillic}\p{N}]/u);
  if (others.length > MAX_KEYS) return [];
  if (others.length > 0) {
    layouts.push({ name: "…", rows: [...digits, ...chunk(others.sort())] });
  }
  if (layouts.length === 0 && digits.length > 0) {
    layouts.push({ name: "123", rows: digits });
  }
  return layouts;
}

function take(used: Set<string>, pattern: RegExp): string[] {
  return [...used].filter((char) => pattern.test(char));
}

function chunk(keys: string[]): string[][] {
  return Array.from(
    { length: Math.ceil(keys.length / KEYS_PER_ROW) },
    (_, row) => keys.slice(row * KEYS_PER_ROW, (row + 1) * KEYS_PER_ROW),
  );
}
