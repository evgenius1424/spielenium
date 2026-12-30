import { isNewer } from "./clock";
import type { Clock, Deck, Item } from "./types";

const NEVER: Clock = { n: 0, by: "" };

export function mergeDecks(a: Deck, b: Deck): Deck {
  const [newer, older] = isNewer(b.clock, a.clock) ? [b, a] : [a, b];
  const removed = new Set([...(newer.removed ?? []), ...(older.removed ?? [])]);
  const named = isNewer(older.named ?? NEVER, newer.named ?? NEVER)
    ? older
    : newer;
  const items = new Map(newer.items.map((item) => [item.id, item]));
  for (const item of older.items) {
    const known = items.get(item.id);
    items.set(item.id, known ? latest(known, item) : item);
  }
  return {
    ...newer,
    name: named.name,
    named: named.named,
    items: [...items.values()].filter((item) => !removed.has(item.id)),
    removed: [...removed],
  };
}

function latest(a: Item, b: Item): Item {
  return isNewer(b.edited ?? NEVER, a.edited ?? NEVER) ? b : a;
}
