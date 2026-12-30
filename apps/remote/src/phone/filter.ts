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

type Folded = { label: string; group: string; starts: string[] };

const foldedItems = new WeakMap<Item, Folded>();

export function filterItems(items: Item[], filter: Filter): Item[] {
  const candidates = items.filter(
    (item) =>
      (!filter.group || item.group === filter.group) &&
      !filter.played?.has(item.id),
  );
  const query = fold(filter.query).trim();
  if (!query) {
    return filter.sort === "added" ? candidates : candidates.sort(byLabel);
  }
  const byStart = candidates.filter((item) => isWordStart(item, query));
  if (byStart.length > 0) {
    return byStart.sort(
      (a, b) =>
        Number(isLabelStart(b, query)) - Number(isLabelStart(a, query)) ||
        byLabel(a, b),
    );
  }
  const inLabel = candidates.filter((item) =>
    foldItem(item).label.includes(query),
  );
  if (inLabel.length > 0) return inLabel.sort(byLabel);
  return candidates
    .filter((item) => foldItem(item).group.startsWith(query))
    .sort(byLabel);
}

export function isWordStart(item: Item, query: string): boolean {
  const { starts } = foldItem(item);
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const joined = terms.join("");
  return (
    starts.some((start) => start.startsWith(joined)) ||
    terms.every((term) => starts.some((start) => start.startsWith(term)))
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

export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ß", "ss");
}

function foldItem(item: Item): Folded {
  const known = foldedItems.get(item);
  if (known) return known;
  const label = fold(item.label);
  const words = label.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const folded = {
    label,
    group: fold(item.group ?? ""),
    starts: words.map((_, index) => words.slice(index).join("")),
  };
  foldedItems.set(item, folded);
  return folded;
}

function isLabelStart(item: Item, query: string): boolean {
  return Boolean(
    foldItem(item).starts[0]?.startsWith(query.replace(/\s+/g, "")),
  );
}

function byLabel(a: Item, b: Item): number {
  return compareLabels(a.label, b.label);
}
