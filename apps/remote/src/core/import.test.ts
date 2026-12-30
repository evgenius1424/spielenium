import { describe, expect, it } from "vitest";

import { filterItems, letterOf } from "../phone/filter";
import { isCode, normalizeCode } from "./ids";
import {
  groupFromPath,
  labelFromPath,
  parseJson,
  parseList,
  stripSharedRoot,
} from "./import";

describe("importing", () => {
  it("reads one phrase per line with # categories", () => {
    const items = parseList(
      "# Animals\nElephant\n\n Octopus \n#Cities\nLisbon",
    );
    expect(items.map(({ label, group }) => [label, group])).toEqual([
      ["Elephant", "Animals"],
      ["Octopus", "Animals"],
      ["Lisbon", "Cities"],
    ]);
  });

  it("keeps supporting the old JSON format", () => {
    const items = parseJson(
      '{"items":[{"name":"Cat","url":"https://x.dev/cat.jpg"},{"name":"Clip","url":"https://x.dev/a.mp4?v=1"},"Word"]}',
    );
    expect(items.map(({ label, kind }) => [label, kind])).toEqual([
      ["Cat", "image"],
      ["Clip", "video"],
      ["Word", "text"],
    ]);
  });

  it("turns paths into labels and categories", () => {
    expect(labelFromPath("Game/Big_cats/snow-leopard.final.png")).toBe(
      "snow leopard.final",
    );
    expect(groupFromPath("Game/Big_cats/lion.png")).toBe("Big cats");
    expect(
      stripSharedRoot([{ path: "Game/a/1.png" }, { path: "Game/2.png" }]),
    ).toEqual([{ path: "a/1.png" }, { path: "2.png" }]);
  });
});

describe("finding", () => {
  it("ranks prefix matches first and ignores accents", () => {
    const items = parseList("Banane\nÄpfel\nAnanas\nSchwarzer Apfel");
    const found = filterItems(items, {
      query: "ap",
      group: null,
      played: null,
      sort: "label",
    });
    expect(found.map((item) => item.label)).toEqual([
      "Äpfel",
      "Schwarzer Apfel",
    ]);
  });

  it("indexes any alphabet", () => {
    expect(["Äpfel", "Слон", "9 lives"].map(letterOf)).toEqual(["A", "С", "#"]);
  });
});

describe("room codes", () => {
  it("accepts sloppy typing", () => {
    expect(normalizeCode("ab-c 234")).toBe("ABC234");
    expect(isCode("ABC234")).toBe(true);
    expect(isCode("ABC23")).toBe(false);
  });
});
