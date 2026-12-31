import { isNewer } from "./clock";
import type { Clock, Deck, RoomState, DeckRecord } from "./types";

const NEVER: Clock = { n: 0, by: "" };

export function canonicalDeck(deck: Deck): Deck {
  const { id, name, named, owner, clock, removed, items } = deck;
  return {
    id,
    name,
    ...(named && { named }),
    ...(owner && { owner }),
    clock,
    removed: removed ?? [],
    items,
  };
}

export function mergeDecks(a: Deck, b: Deck): Deck {
  const newer = winner(
    a,
    b,
    (d) => d.clock,
    (d) => [d.owner],
  );
  const named = winner(
    a,
    b,
    (d) => d.named ?? NEVER,
    (d) => d.name,
  );
  const removed = new Set([...(a.removed ?? []), ...(b.removed ?? [])]);
  const items = new Map<string, Deck["items"][number]>();
  for (const item of [...a.items, ...b.items]) {
    if (removed.has(item.id)) continue;
    const old = items.get(item.id);
    items.set(
      item.id,
      old
        ? winner(
            old,
            item,
            (i) => i.edited ?? NEVER,
            (i) => i,
          )
        : item,
    );
  }
  return canonicalDeck({
    id: newer.id,
    name: named.name,
    ...(named.named && { named: named.named }),
    ...(newer.owner && { owner: newer.owner }),
    clock: newer.clock,
    removed: [...removed].sort(),
    items: [...items.values()].sort(
      (x, y) => (x.position ?? 0) - (y.position ?? 0) || compare(x.id, y.id),
    ),
  });
}

export function mergeRooms(a: RoomState, b: RoomState): RoomState {
  const head = winner(
    a,
    b,
    (r) => r.clock,
    (r) => [r.deckId, r.live, r.blank, r.paused],
  );
  const marks = new Map<string, NonNullable<RoomState["marks"]>[number]>();
  for (const r of [a, b]) {
    for (const mark of r.marks ??
      r.played.map((id) => ({ id, value: true, clock: r.clock }))) {
      const old = marks.get(mark.id);
      marks.set(
        mark.id,
        old
          ? winner(
              old,
              mark,
              (m) => m.clock,
              (m) => m.value,
            )
          : mark,
      );
    }
  }
  const sorted = [...marks.values()].sort((x, y) => compare(x.id, y.id));
  return {
    ...head,
    marks: sorted,
    played: sorted.filter((m) => m.value).map((m) => m.id),
  };
}

function winner<T>(
  a: T,
  b: T,
  clock: (value: T) => Clock,
  key: (value: T) => unknown,
) {
  if (isNewer(clock(a), clock(b))) return a;
  if (isNewer(clock(b), clock(a))) return b;
  return JSON.stringify(key(a)) > JSON.stringify(key(b)) ? a : b;
}
function compare(a: string, b: string) {
  return a === b ? 0 : a < b ? -1 : 1;
}

export function mergeStored(a: DeckRecord, b: DeckRecord): DeckRecord {
  if ("deleted" in a) {
    if ("deleted" in b) return isNewer(b.deleted, a.deleted) ? b : a;
    return b.presented && isNewer(b.presented, a.deleted) ? b : a;
  }
  if ("deleted" in b)
    return a.presented && isNewer(a.presented, b.deleted)
      ? { ...b, deleted: a.presented }
      : b;
  return {
    deck: mergeDecks(a.deck, b.deck),
    usedAt: Math.max(a.usedAt, b.usedAt),
    presented: isNewer(a.presented ?? NEVER, b.presented ?? NEVER)
      ? a.presented
      : b.presented,
  };
}
