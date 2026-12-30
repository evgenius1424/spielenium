import { afterEach, expect, it, vi } from "vitest";
import { memoryStore, Hub, settle } from "../test/fakes";
import { Engine } from "./engine";
import { importFiles } from "./import";
import { hashBlob } from "./ids";
import type { LinkHandlers, Message, Item } from "./types";

const running: Engine[] = [];
afterEach(() => running.splice(0).forEach((e) => e.stop()));
const words = Array.from({ length: 100 }, (_, i): Item => ({
  kind: "text",
  id: String(i),
  label: "word " + i,
}));
async function pair() {
  const hub = new Hub();
  const traffic: string[] = [];
  let drop: Message["t"] | undefined;
  const store = memoryStore();
  let receive!: LinkHandlers;
  const nodes = ["a", "b"].map((id) => {
    const link = hub.link(id);
    const engine = new Engine({
      code: "ABCDEF",
      role: "remote",
      writer: id,
      store: id === "a" ? store : memoryStore(),
      links: [
        {
          ...link,
          start: (h) => {
            if (id === "a") receive = h;
            link.start(h);
          },
          send: (m, p) => {
            traffic.push(JSON.stringify(m));
            if (m.t === drop) {
              drop = undefined;
              return;
            }
            link.send(m, p);
          },
        },
      ],
    });
    running.push(engine);
    return engine;
  });
  const a = nodes[0]!,
    b = nodes[1]!;
  await a.start();
  await b.start();
  await b.addItems(words, new Map());
  await settle();
  const snapshot = b.getSnapshot();
  const sync: Message = {
    t: "sync",
    deck: snapshot.deck,
    state: snapshot.room,
    status: snapshot.self,
  };
  return {
    a,
    b,
    store,
    traffic,
    lose: (type: Message["t"]) => {
      drop = type;
    },
    deliver: (m: Message = sync) =>
      receive.onMessage("b", JSON.parse(JSON.stringify(m))),
    id: snapshot.deck!.id,
  };
}
it("rejects a delayed sync and deck after delete until a new presentation", async () => {
  const { a, b, deliver, id } = await pair();
  await a.deleteDeck(id);
  deliver();
  deliver({ t: "deck", deck: b.getSnapshot().deck! });
  await settle();
  expect(a.getSnapshot().decks).toEqual([]);
  b.present(id);
  await settle();
  expect(a.getSnapshot().deck).toEqual(b.getSnapshot().deck);
});
it("sends a bounded idle digest without waking subscribers or storage", async () => {
  const { a, b, traffic, store } = await pair();
  const listener = vi.fn(),
    save = vi.spyOn(store, "saveDeck"),
    room = vi.spyOn(store, "saveRoom");
  a.subscribe(listener);
  traffic.length = 0;
  for (let i = 0; i < 3; i++) {
    a["tick"]();
    b["tick"]();
    await settle();
  }
  expect(traffic).toHaveLength(6);
  expect(Math.max(...traffic.map((x) => x.length))).toBeLessThan(512);
  expect(listener).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(room).not.toHaveBeenCalled();
});
it("does not count a batch if the import destination disappears during a write", async () => {
  const store = memoryStore(),
    e = new Engine({ code: "ABCDEF", role: "remote", store, links: [] });
  running.push(e);
  await e.start();
  const target = e.createDeck("target");
  const blob = new Blob(["x"]),
    hash = await hashBlob(blob);
  const put = store.putBlob;
  store.putBlob = async (k, v) => {
    await put(k, v);
    await e.deleteDeck(target);
  };
  const result = await importFiles(
    [new File(["abc"], "list.txt")],
    {
      add: (batch) => e.addItems(batch.items, new Map([[hash, blob]]), target),
      restore: async () => {},
    },
    () => {},
  );
  expect(result.added).toBe(0);
  expect(result.items).toEqual([]);
  expect(e.getSnapshot().decks).toEqual([]);
});

it("repairs a lost deck edit in one heartbeat without retransmitting room state", async () => {
  const { a, b, id, traffic, lose } = await pair();
  lose("deck");
  b.renameDeck(id, "repaired");
  await settle();
  expect(a.getSnapshot().deck?.name).not.toBe("repaired");
  traffic.length = 0;
  b["tick"]();
  await settle();
  expect(a.getSnapshot().deck?.name).toBe("repaired");
  expect(traffic.map((x) => JSON.parse(x).t)).not.toContain("state");
  traffic.length = 0;
  b["tick"]();
  await settle();
  expect(traffic.map((x) => JSON.parse(x).t)).toEqual(["digest"]);
});
