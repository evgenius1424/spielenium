import { afterEach, expect, it, vi } from "vitest";
import { createBrowserStore } from "./store";
import { Engine } from "./engine";
import { hashBlob } from "./ids";
import type { RoomState } from "./types";

const { db, quota } = vi.hoisted(() => ({
  db: new Map<string, Map<string, unknown>>(),
  quota: { fail: false },
}));
vi.mock("idb-keyval", () => ({
  createStore: (name: string) => {
    if (!db.has(name)) db.set(name, new Map());
    return db.get(name);
  },
  get: async (k: string, d: Map<string, unknown>) => d.get(k),
  set: async (k: string, v: unknown, d: Map<string, unknown>) => d.set(k, v),
  update: async (
    k: string,
    fn: (x: unknown) => unknown,
    d: Map<string, unknown>,
  ) => {
    if (quota.fail) throw new Error("quota");
    d.set(k, fn(d.get(k)));
  },
  keys: async (d: Map<string, unknown>) => [...d.keys()],
  entries: async (d: Map<string, unknown>) => [...d],
  delMany: async (keys: string[], d: Map<string, unknown>) =>
    keys.forEach((k) => d.delete(k)),
}));
afterEach(() => {
  db.clear();
  quota.fail = false;
});
it("merges later durable writes over quota fallback across tabs", async () => {
  const a = createBrowserStore(),
    b = createBrowserStore();
  function state(n: number): RoomState {
    return {
      clock: { n, by: "x" },
      live: null,
      deckId: null,
      blank: false,
      paused: false,
      played: [],
    };
  }
  quota.fail = true;
  await a.saveRoom("room", state(1));
  expect((await a.loadRoom("room"))?.clock.n).toBe(1);
  quota.fail = false;
  await b.saveRoom("room", state(3));
  await a.saveRoom("room", state(2));
  expect((await a.loadRoom("room"))?.clock.n).toBe(3);
  expect((await b.loadRoom("room"))?.clock.n).toBe(3);
});
it("copies legacy order and verified files without changing old records", async () => {
  const store = createBrowserStore();
  const blob = new Blob(["x"]),
    hash = await hashBlob(blob);
  const clock = { n: 7, by: "old" };
  const deck = {
    id: "d",
    name: "D",
    clock,
    items: [
      {
        id: "z",
        label: "z",
        kind: "image",
        media: { type: "image/png", size: 1, hash },
      },
      { id: "a", label: "a", kind: "text" },
    ],
  };
  db.get("spielenium-decks")!.set("d", { deck, usedAt: 1 });
  db.get("spielenium-rooms")!.set("remote:ABCDEF", {
    clock,
    live: "z",
    deckId: "d",
    blank: false,
    paused: false,
    played: ["z"],
  });
  db.get("spielenium-blobs")!.set(hash, {
    buffer: await blob.arrayBuffer(),
    type: "image/png",
  });
  const engine = new Engine({
    code: "ABCDEF",
    role: "remote",
    store,
    links: [],
  });
  await engine.start();
  expect(engine.getSnapshot().deck?.items.map((i) => i.id)).toEqual(["z", "a"]);
  expect(engine.getSnapshot().room.live).toBe("z");
  expect(await (await engine.getBlob(hash))?.text()).toBe("x");
  engine.renameDeck("d", "new");
  expect(deck.name).toBe("D");
  engine.stop();
});
