import trace from "../../spec/traces/Deck-Sort.txt?raw";
import { expect, it, afterEach, vi } from "vitest";
import { Hub, memoryStore, settle } from "../test/fakes";
import { Engine } from "./engine";
import { mergeDecks } from "./deck";
import { hashBlob } from "./ids";
import type { Link, Item, LinkHandlers } from "./types";

const engines: Engine[] = [];
afterEach(() => {
  engines.splice(0).forEach((e) => e.stop());
  vi.useRealTimers();
});
function node(links: Link[] = [], store = memoryStore(), deviceId = "tab") {
  const e = new Engine({
    code: "ABCDEF",
    role: "remote",
    links,
    store,
    deviceId,
  });
  engines.push(e);
  return e;
}
const words = ["a", "b", "c"].map((id): Item => ({
  kind: "text",
  id,
  label: id,
}));
it("canonical order under three concurrent edits", () => {
  const [a, b, c] = words.map((item) => ({
    id: "d",
    name: "D",
    clock: { n: 1, by: item.id },
    items: [item],
  }));
  expect(mergeDecks(mergeDecks(a!, b!), c!)).toEqual(
    mergeDecks(mergeDecks(a!, c!), b!),
  );
});
it("relays across links and repairs a lost state", async () => {
  const x = new Hub(),
    y = new Hub(),
    link = x.link("a");
  const a = node([link]),
    b = node([x.link("b"), y.link("b")]),
    c = node([y.link("c")]);
  for (const e of [a, b, c]) await e.start();
  await a.addItems(words, new Map());
  await settle();
  const send = link.send;
  link.send = () => {};
  a.show("b");
  link.send = send;
  a["tick"]();
  await settle();
  expect(c.getSnapshot().room.live).toBe("b");
});
it("separates tab writers and joins played marks", async () => {
  const h = new Hub(),
    a = node([h.link("a")]),
    b = node([h.link("b")]);
  await a.start();
  await b.start();
  await a.addItems(words, new Map());
  await settle();
  a.show("a");
  b.show("b");
  expect(a.getSnapshot().room.clock).not.toEqual(b.getSnapshot().room.clock);
  await settle();
  expect(a.getSnapshot().room).toEqual(b.getSnapshot().room);
  expect(a.getSnapshot().room.played).toEqual(["a", "b"]);
  a.removeItems(["c"]);
  b.show("c");
  await settle();
  expect(a.getSnapshot().room.live).toBeNull();
  expect(b.getSnapshot().room.live).toBeNull();
});
it("pins the destination and bytes while importing", async () => {
  const s = memoryStore(),
    e = node([], s);
  await e.start();
  const drop = e.createDeck("drop"),
    target = e.createDeck("target");
  const blob = new Blob(["x"]),
    hash = await hashBlob(blob);
  let resume = () => {};
  const wait = new Promise<void>((r) => {
    resume = r;
  });
  const put = s.putBlob;
  s.putBlob = async (k, v) => {
    if (k !== hash) await wait;
    await put(k, v);
  };
  const second = new Blob(["y"]),
    key = await hashBlob(second);
  const adding = e.addItems(
    [
      {
        id: "a",
        label: "a",
        kind: "image",
        media: { hash, size: 1, type: "image/png" },
      },
    ],
    new Map([
      [hash, blob],
      [key, second],
    ]),
  );
  await settle();
  e.createDeck("other");
  await e.deleteDeck(drop);
  resume();
  await adding;
  e.present(target);
  expect(e.getSnapshot().deck?.items).toHaveLength(1);
  expect(await e.getBlob(hash)).toBeTruthy();
  await s.deleteBlobs([hash]);
  await e.getBlob(hash);
  expect(e.getSnapshot().have).toBe(0);
});
it("stop during restore prevents link startup", async () => {
  const l = new Hub().link("a"),
    start = vi.spyOn(l, "start"),
    e = node([l]);
  const pending = e.start();
  e.stop();
  await pending;
  expect(start).not.toHaveBeenCalled();
});
it("backs off bad bytes and ignores foreign lack", async () => {
  let h!: LinkHandlers;
  const l = new Hub().link("a"),
    send = vi.fn();
  const e = node([
    {
      ...l,
      send,
      start: (handlers) => {
        h = handlers;
      },
    },
  ]);
  await e.start();
  const hash = "0".repeat(64);
  await e.addItems(
    [
      {
        kind: "image",
        id: "a",
        label: "a",
        media: { hash, type: "image/png", size: 1 },
      },
    ],
    new Map(),
  );
  h.onJoin("x");
  h.onJoin("y");
  h.onMessage("y", { t: "lack", hash });
  h.onBlob("x", hash, new Blob(["z"]));
  await settle();
  expect(send.mock.calls.filter(([m]) => m.t === "want")).toHaveLength(1);
});

it("replays commands after restore without rolling back a saved clock", async () => {
  const store = memoryStore(),
    before = node([], store);
  await before.start();
  await before.addItems(words, new Map());
  before.show("a");
  before.setPaused(true);
  const n = before.getSnapshot().room.clock.n;
  before.stop();
  const after = node([], store);
  const starting = after.start();
  after.show("b");
  await starting;
  expect(after.getSnapshot().room).toMatchObject({
    live: "b",
    clock: { n: n + 1 },
  });
});

it("validates nested clocks and recovers when state precedes deck", async () => {
  let h!: LinkHandlers;
  const e = node([
    {
      ...new Hub().link("e"),
      start: (x) => {
        h = x;
      },
    },
  ]);
  await e.start();
  h.onJoin("x");
  const state = {
    ...e.getSnapshot().room,
    deckId: "d",
    live: "a",
    clock: { n: 2, by: "x" },
  };
  h.onMessage("x", {
    t: "state",
    state: { ...state, clock: { n: Number.MAX_SAFE_INTEGER, by: "x" } },
  });
  expect(e.getSnapshot().room.deckId).toBeNull();
  h.onMessage("x", { t: "state", state });
  expect(e.getSnapshot().room.live).toBeNull();
  h.onMessage("x", {
    t: "deck",
    deck: { id: "d", name: "D", clock: state.clock, items: words },
  });
  expect(e.getSnapshot().room.live).toBe("a");
});

it("keeps all batches in the captured deck", async () => {
  const e = node();
  await e.start();
  const target = e.importTarget();
  await e.addItems(words.slice(0, 1), new Map(), target);
  e.createDeck("other");
  await e.addItems(words.slice(1), new Map(), target);
  expect(e.getSnapshot().deck?.items).toHaveLength(0);
  e.present(target);
  expect(e.getSnapshot().deck?.items).toHaveLength(3);
});

it("does not revive a replaced transport or discard its replacement", async () => {
  const { createLink } = await import("./links");
  const leaves: ((event: { peerId: string }) => void)[] = [];
  const joins: typeof leaves = [];
  const onLeave = vi.fn(),
    onJoin = vi.fn();
  let count = 0;
  let isAsleep = false;
  const join = () => {
    if (++count === 2) throw Error("offline");
    return {
      getPeers: () => ({ p: {}, q: {} }),
      ping: async (id: string) => {
        if (id === "q" || isAsleep) throw Error("half open");
        return 1;
      },
      leave: async () => {},
      makeAction: () => ({ onMessage: () => {}, onReceiveProgress: () => {} }),
      onPeerLeave: (f: (typeof leaves)[number]) => leaves.push(f),
      onPeerJoin: (f: (typeof joins)[number]) => joins.push(f),
    };
  };
  const link = createLink(
    join as unknown as Parameters<typeof createLink>[0],
    [],
    "ABCDEF",
  );
  link.start({
    onLeave,
    onJoin,
    onBlob: vi.fn(),
    onMessage: vi.fn(),
    onProgress: vi.fn(),
  });
  await settle();
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 7000);
  link.probe();
  await settle();
  expect(count).toBe(1);
  isAsleep = true;
  link.probe();
  await settle();
  link.probe();
  await settle();
  expect(count).toBe(3);
  joins[1]!({ peerId: "p" });
  onLeave.mockClear();
  leaves[0]!({ peerId: "p" });
  expect(onLeave).not.toHaveBeenCalled();
  expect(onJoin).toHaveBeenCalledOnce();
  link.close();
  joins[1]!({ peerId: "p" });
  expect(onJoin).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

it("replays checker delivery order against mergeDecks", () => {
  const order = [...trace.matchAll(/order + = <<([0-9, ]+)>>/g)]
    .at(-1)?.[1]
    ?.split(", ")
    .map(Number);
  expect(order).toHaveLength(3);
  const deck = order!
    .map((rank) => ({
      id: "d",
      name: "D",
      clock: { n: 1, by: String(rank) },
      items: [words[rank - 1]!],
    }))
    .reduce(mergeDecks);
  expect(deck.items).toEqual(words);
});

it("probes a stranded screen and keeps urgent requests within the cap", async () => {
  const l = new Hub().link("screen"),
    probe = vi.fn();
  let handlers!: LinkHandlers;
  const screen = new Engine({
    code: "ABCDEF",
    role: "display",
    links: [
      {
        ...l,
        probe,
        start: (h) => {
          handlers = h;
        },
      },
    ],
    store: memoryStore(),
  });
  engines.push(screen);
  await screen.start();
  const items = Array.from({ length: 6 }, (_, n): Item => ({
    kind: "image",
    id: String(n),
    label: String(n),
    media: { hash: String(n).repeat(64), type: "image/png", size: 1 },
  }));
  await screen.addItems(items, new Map());
  handlers.onJoin("x");
  screen.show("5");
  expect(screen["inflight"].size).toBe(4);
  expect(screen["inflight"].has("5".repeat(64))).toBe(true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 15000);
  screen["tick"]();
  expect(probe).toHaveBeenCalledOnce();
});
