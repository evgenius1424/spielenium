import { describe, expect, it } from "vitest";

import type { Item } from "../core/types";
import { filterItems } from "./filter";
import { keyboardsFor } from "./keyboard";

describe("filterItems", () => {
  it("prefers the start of a name, then the start of a word", () => {
    const items = named("Elephant", "Bengal tiger", "Turtle", "Tiger");
    expect(find(items, "t")).toEqual(["Tiger", "Turtle", "Bengal tiger"]);
    expect(find(items, "ti")).toEqual(["Tiger", "Bengal tiger"]);
  });

  it("falls back to letters inside a name, then to categories", () => {
    const items = [...named("Elephant"), ...named("Lisbon", "Oslo")];
    items[1]!.group = items[2]!.group = "Cities";
    expect(find(items, "pha")).toEqual(["Elephant"]);
    expect(find(items, "cit")).toEqual(["Lisbon", "Oslo"]);
  });

  it("ignores spaces, accents and word order", () => {
    const items = named("Polar bear", "Éclair", "Weiße Straße");
    expect(find(items, "polarb")).toEqual(["Polar bear"]);
    expect(find(items, "bear po")).toEqual(["Polar bear"]);
    expect(find(items, "ec")).toEqual(["Éclair"]);
    expect(find(items, "strass")).toEqual(["Weiße Straße"]);
  });
});

describe("keyboardsFor", () => {
  it("offers the alphabets the names use, most used first", () => {
    const names = (items: Item[]) =>
      keyboardsFor(items, "en").map(({ name }) => name);
    expect(names(named("Tiger"))).toEqual(["ABC"]);
    expect(names(named("Тигр", "Слон", "Cat"))).toEqual(["АБВ", "ABC"]);
    expect(names(named("Τίγρη"))).toEqual(["…"]);
  });

  it("adds digits and unusual letters only when names have them", () => {
    expect(keyboardsFor(named("Tiger"), "en")[0]!.rows).toHaveLength(3);
    expect(keyboardsFor(named("Łoś 2"), "en")[0]!.rows).toHaveLength(5);
    expect(keyboardsFor(named("Zebra"), "de-DE")[0]!.rows[0]).toContain("z");
  });
});

function find(items: Item[], query: string): string[] {
  return filterItems(items, {
    query,
    group: null,
    played: null,
    sort: "label",
  }).map((item) => item.label);
}

function named(...labels: string[]): Item[] {
  return labels.map((label) => ({ id: label, kind: "text", label }));
}
