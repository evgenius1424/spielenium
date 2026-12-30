import { afterEach, expect, it, vi } from "vitest";
import { createBrowserStore } from "./store";
import { Engine } from "./engine";
import { hashBlob } from "./ids";
import type { RoomState } from "./types";

const { db, quota, cuts } = vi.hoisted(() => ({
  cuts: [] as Map<string, Map<string, unknown>>[],
  db: new Map<string, Map<string, unknown>>(),
  quota: { fail: false, blob: false },
}));
vi.mock("idb-keyval", () => ({
  createStore: (name: string) => {
    if (!db.has(name)) db.set(name, new Map());
    return db.get(name);
  },
  get: async (k: string, d: Map<string, unknown>) => d.get(k),
  set: async (k: string, v: unknown, d: Map<string, unknown>) => {
    if (quota.blob && d === db.get("spielenium-v2-blobs")) throw Error("quota");
    d.set(k, v);
    cuts.push(structuredClone(db));
  },
  update: async (
    k: string,
    fn: (x: unknown) => unknown,
    d: Map<string, unknown>,
  ) => {
    if (quota.fail) throw new Error("quota");
    d.set(k, fn(d.get(k)));
    cuts.push(structuredClone(db));
  },
  keys: async (d: Map<string, unknown>) => [...d.keys()],
  entries: async (d: Map<string, unknown>) => [...d],
  delMany: async (keys: string[], d: Map<string, unknown>) =>
    keys.forEach((k) => d.delete(k)),
}));
afterEach(() => {
  db.clear();
  cuts.length = 0;
  quota.fail = false;
  quota.blob = false;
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

it("resumes a quota-interrupted migration without reviving deleted legacy decks", async () => {
  const first = createBrowserStore();
  const blob = new Blob(["x"]),
    hash = await hashBlob(blob);
  const clock = { n: 1, by: "old" };
  for (const id of ["gone", "keep"])
    db.get("spielenium-decks")!.set(id, {
      usedAt: 1,
      deck: {
        id,
        name: id,
        clock,
        items: [
          {
            kind: "image",
            id,
            label: id,
            media: { type: "image/png", size: 1, hash },
          },
        ],
      },
    });
  db.get("spielenium-blobs")!.set(hash, {
    buffer: await blob.arrayBuffer(),
    type: "image/png",
  });
  quota.blob = true;
  const a = new Engine({
    code: "ABCDEF",
    role: "remote",
    store: first,
    links: [],
  });
  await a.start();
  expect(a.getSnapshot().decks).toHaveLength(2);
  await a.deleteDeck("gone");
  a.stop();
  quota.blob = false;
  const b = new Engine({
    code: "ABCDEF",
    role: "remote",
    store: createBrowserStore(),
    links: [],
  });
  await b.start();
  b.stop();
  expect(b.getSnapshot().decks.map((d) => d.id)).toEqual(["keep"]);
  expect(db.get("spielenium-v2-blobs")!.has(hash)).toBe(true);
});

it.each(Array.from({ length: 8 }, (_, i) => i + 1))(
  "recovers every durable write prefix with two tabs and an interrupted upgrade, seed %i",
  async (seed) => {
    let state = seed;
    const fault = () =>
      ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) & 256) !== 0;
    const first = createBrowserStore();
    const blob = new Blob(["legacy"]),
      hash = await hashBlob(blob);
    const clock = { n: 1, by: "old" };
    const deck = {
      id: "old",
      name: "saved",
      clock,
      items: [
        {
          kind: "image",
          id: "photo",
          label: "P",
          media: { hash, size: 6, type: "image/png" },
        },
      ],
    };
    db.get("spielenium-decks")!.set("old", { deck, usedAt: 1 });
    db.get("spielenium-blobs")!.set(hash, {
      buffer: await blob.arrayBuffer(),
      type: "image/png",
    });
    const open = async (store = createBrowserStore()) => {
      const engine = new Engine({
        code: "ABCDEF",
        role: "remote",
        store,
        links: [],
      });
      await engine.start();
      return engine;
    };
    cuts.push(structuredClone(db));
    quota.blob = fault();
    const a = await open(first),
      b = await open();
    a.present("old");
    quota.blob = false;
    for (let i = 0; i < 4; i++) {
      quota.fail = fault();
      (fault() ? a : b).renameDeck("old", "other tab " + i);
    }
    quota.fail = false;
    await a.deleteDeck("old");

    b.renameDeck("old", "late write");
    const fresh = b.createDeck("new");
    await b.addItems(
      [{ id: "text", kind: "text", label: "content" }],
      new Map(),
    );
    a.stop();
    b.stop();
    const checkpoints = cuts.splice(0);
    expect(checkpoints.length).toBeGreaterThan(7);
    for (const [index, snapshot] of checkpoints.entries()) {
      db.clear();
      for (const [key, value] of snapshot) db.set(key, value);
      const restarted = await open();
      const ids = restarted.getSnapshot().decks.map((d) => d.id);
      const record = snapshot.get("spielenium-v2-decks")?.get("old");
      if (record && typeof record === "object" && "deleted" in record)
        expect(ids, "cut " + index).not.toContain("old");
      else {
        expect(ids, "cut " + index).toContain("old");
        expect(await (await restarted.getBlob(hash))?.text()).toBe("legacy");
      }
      if (index === checkpoints.length - 1) expect(ids).toEqual([fresh]);
      restarted.stop();
    }
  },
);

it("keeps a failed durable delete visible instead of reporting a temporary deletion", async () => {
  const store = createBrowserStore();
  const a = new Engine({ code: "ABCDEF", role: "remote", store, links: [] });
  await a.start();
  const id = a.createDeck("persistent");
  quota.fail = true;
  await a.deleteDeck(id);
  expect(a.getSnapshot().decks.map((d) => d.id)).toContain(id);
  a.stop();
});

it("keeps a deletion made from a different room with a lower clock", async () => {
  const open = async (code: string) => {
    const engine = new Engine({
      code,
      role: "remote",
      store: createBrowserStore(),
      links: [],
    });
    await engine.start();
    return engine;
  };
  const a = await open("ABCDEF");
  const id = a.createDeck("shared");
  a.present(id);
  a.stop();
  const b = await open("GHIJKL");
  await b.deleteDeck(id);
  b.stop();
  const c = await open("ABCDEF");
  expect(c.getSnapshot().decks).toEqual([]);
  c.stop();
});
