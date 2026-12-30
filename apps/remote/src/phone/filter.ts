import { compareLabels } from "../core/import";
import type { Item } from "../core/types";

export const OTHER_LETTER = "#";

export type Sort = "label" | "added";

export type Filter = {
  query: string;
  group: string | null;
  played: Set<string> | null;
  sort: Sort;
};

export function filterItems(items: Item[], filter: Filter): Item[] {
  const terms = fold(filter.query).split(/\s+/).filter(Boolean);
  const matching = items.filter(
    (item) =>
      (!filter.group || item.group === filter.group) &&
      !filter.played?.has(item.id) &&
      terms.every((term) => matches(item, term)),
  );
  if (filter.sort === "added" && terms.length === 0) return matching;
  const first = terms[0];
  return matching.sort(
    (a, b) =>
      (first ? rank(a, first) - rank(b, first) : 0) ||
      compareLabels(a.label, b.label),
  );
}

export function groupsOf(items: Item[]): string[] {
  const groups = new Set(items.flatMap((item) => item.group ?? []));
  return [...groups].sort(compareLabels);
}

export function letterOf(label: string): string {
  const first = Array.from(fold(label))[0]?.toUpperCase() ?? OTHER_LETTER;
  return /\p{L}/u.test(first) ? first : OTHER_LETTER;
}

function matches(item: Item, term: string): boolean {
  return (
    fold(item.label).includes(term) || fold(item.group ?? "").includes(term)
  );
}

function rank(item: Item, term: string): number {
  const label = fold(item.label);
  if (label.startsWith(term)) return 0;
  if (label.split(/\s+/).some((word) => word.startsWith(term))) return 1;
  return 2;
}

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
