import { it, vi } from "vitest";
import { memoryStore } from "../test/fakes";
import { Engine } from "./engine";
import type { LinkHandlers, Message, Link, Item } from "./types";

it("converges after loss, duplication, reordering, partition and restart", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const first = Number(process.env.FIRST_SEED ?? 1);
    for (
      let seed = first;
      seed < first + Number(process.env.SEEDS ?? 64);
      seed++
    ) {
      try {
        await run(seed);
      } catch (error) {
        throw new Error("FIRST_SEED=" + seed + " SEEDS=1", { cause: error });
      }
    }
  } finally {
    vi.useRealTimers();
  }
}, 600000);

async function run(seed: number) {
  const blob = new Blob(["x"]);
  const hash =
    "2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881";
  let state = seed;
  function pick(n: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 4294967296);
  }
  let epoch = 0,
    serial = 0,
    traffic = 0;
  const uuid = vi
    .spyOn(crypto, "randomUUID")
    .mockImplementation(
      () =>
        `${String(++serial).padStart(8, "0")}-0000-4000-8000-000000000000` as ReturnType<
          typeof crypto.randomUUID
        >,
    );
  const choose = vi
    .spyOn(Math, "random")
    .mockImplementation(() => pick(65536) / 65536);
  vi.setSystemTime(1000000000);

  const handlers = new Map<number, LinkHandlers>();
  const queue: { from: number; to: number; message: string }[] = [];
  const stores = [memoryStore(), memoryStore(), memoryStore()];
  const mesh = pick(2);
  let split = false,
    loss = true;
  function adjacent(a: number, b: number) {
    return (
      a !== b &&
      (mesh || Math.abs(a - b) === 1) &&
      (!split || (a !== 2 && b !== 2))
    );
  }
  function open(from: number) {
    const link: Link = {
      start: (h) => {
        handlers.set(from, h);
        for (const [to, peer] of handlers)
          if (adjacent(from, to)) {
            h.onJoin(String(to));
            peer.onJoin(String(from));
          }
      },
      close: () => {
        handlers.delete(from);
        for (const p of handlers.values()) p.onLeave(String(from));
      },
      probe: () => {},
      sendBlob: async (key, bytes, id) => {
        if (!adjacent(from, Number(id)) || (loss && pick(3) === 0)) return;
        handlers
          .get(Number(id))
          ?.onBlob(
            String(from),
            key,
            loss && pick(4) === 0 ? new Blob(["bad"]) : bytes.slice(),
          );
      },
      send: (message, id) => {
        if (message.t !== "digest") traffic++;
        for (const to of handlers.keys()) {
          if (
            !adjacent(from, to) ||
            (id && id !== String(to)) ||
            (loss && pick(4) === 0)
          )
            continue;
          queue.push({ from, to, message: JSON.stringify(message) });
          if (loss && pick(4) === 0)
            queue.push({ from, to, message: JSON.stringify(message) });
        }
      },
    };
    return new Engine({
      verify: async (key, bytes) =>
        key === hash && (await bytes.text()) === "x",
      writer: String(++epoch),
      links: [link],
      store: stores[from]!,
      role: from === 2 ? "display" : "remote",
      code: "ABCDEF",
      deviceId: String(from),
    });
  }
  function drain(limit: number) {
    while (queue.length && limit-- > 0) {
      const i = pick(queue.length),
        { from, to, message } = queue[i]!;
      queue[i] = queue.at(-1)!;
      queue.pop();
      if (adjacent(from, to))
        handlers
          .get(to)
          ?.onMessage(String(from), JSON.parse(message) as Message);
    }
  }
  const nodes = stores.map((_, i) => open(i));
  const word = (id: string): Item => ({ kind: "text", id, label: id });
  try {
    for (const e of nodes) await e.start();
    await nodes[0]!.addItems(
      [
        ...["a", "b", "c"].map(word),
        {
          id: "file",
          label: "asset",
          kind: "image",
          media: { hash, size: 1, type: "image/png" },
        },
      ],
      new Map([[hash, blob]]),
    );
    drain(12);
    split = true;
    for (let i = 0; i < 3; i++) {
      const e = nodes[i]!;
      await e.addItems([word("n" + i)], new Map());
      e.show("n" + i);
      e.renameDeck(e.getSnapshot().deck!.id, "name" + i);
      e.renameItem("n" + i, "edited" + i);
      drain(pick(10));
    }
    nodes[0]!.removeItems(["a"]);
    const index = pick(3);
    nodes[index]!.stop();
    nodes[index] = open(index);
    await nodes[index]!.start();
    split = false;
    loss = false;
    for (const [i, h] of handlers)
      for (const j of handlers.keys()) if (adjacent(i, j)) h.onJoin(String(j));
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(Date.now() + 10000);
      for (const e of nodes) e["tick"]();
      drain(2000);
      for (let j = 0; j < 12; j++) await Promise.resolve();
      if (!queue.length && nodes.every((e) => e.getSnapshot().have === 1))
        break;
    }
    for (const e of nodes)
      if (
        (await (await e.getBlob(hash))?.text()) !== "x" ||
        e.getSnapshot().have !== 1
      )
        throw Error("missing or invalid bytes");
    const snapshots = nodes.map((e) => e.getSnapshot());
    const canonical = snapshots.map(({ room, deck }) =>
      JSON.stringify([room, deck]),
    );
    const { room, deck } = snapshots[0]!;
    if (
      queue.length ||
      new Set(canonical).size !== 1 ||
      !deck ||
      room.deckId !== deck.id ||
      deck.items.some((i) => i.id === "a") ||
      (room.live && !deck.items.some((i) => i.id === room.live)) ||
      [0, 1, 2].some(
        (i) =>
          !room.played.includes("n" + i) ||
          !deck.items.some((x) => x.id === "n" + i && x.label === "edited" + i),
      )
    )
      throw Error(JSON.stringify(canonical));
    loss = true;
    const actions = Array.from({ length: 20 }, (_, i) => i);
    while (actions.length) {
      const action = actions.splice(pick(actions.length), 1)[0];
      const at = pick(nodes.length),
        e = nodes[at]!;
      const { deck, decks } = e.getSnapshot();
      const item = deck?.items[pick(deck.items.length)];
      const id = "extra" + actions.length;
      switch (action) {
        case 0:
          e.createDeck(id);
          break;
        case 1:
          if (decks.length) e.present(decks[pick(decks.length)]!.id);
          break;
        case 2:
          if (deck) await e.deleteDeck(deck.id);
          break;
        case 3: {
          const removal = e.removeItems([item?.id ?? "b"]);
          drain(pick(6));
          if (removal) e.undoRemoval(removal);
          break;
        }
        case 4:
          await e.restoreDecks([
            { name: id, items: [word(id)], blobs: new Map() },
          ]);
          break;
        case 5:
          e.step(pick(2) ? 1 : -1);
          break;
        case 6:
          e.random();
          break;
        case 7:
          e.setBlank(!!pick(2));
          break;
        case 8:
          e.setPaused(!!pick(2));
          break;
        case 9:
          if (item) e.togglePlayed(item.id);
          break;
        case 10:
          e.resetPlayed();
          break;
        case 11:
          e.probe();
          break;
        case 12:
          e.report({ showing: item?.id ?? null });
          break;
        case 13:
          e.exportDecks(pick(2) ? "deck" : "all");
          break;
        case 14:
          await e.addItems([word(id)], new Map(), e.importTarget());
          break;
        case 15:
          if (item) e.show(item.id);
          break;
        case 16:
          if (deck) e.renameDeck(deck.id, id);
          break;
        case 17:
          if (item) e.renameItem(item.id, id);
          break;
        case 18:
          e.stop();
          nodes[at] = open(at);
          await nodes[at]!.start();
          break;
        case 19:
          e.onBlob(hash, () => {})();
          await e.getBlob(hash);
          break;
      }
      drain(pick(8));
    }
    loss = false;
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(Date.now() + 10000);
      for (const e of nodes) e["tick"]();
      drain(2000);
      for (let j = 0; j < 12; j++) await Promise.resolve();
    }
    const final = nodes.map((e) => {
      const { room, deck } = e.getSnapshot();
      if (
        (room.deckId ?? null) !== (deck?.id ?? null) ||
        (room.live && !deck?.items.some((i) => i.id === room.live))
      )
        throw Error("dangling live");
      return JSON.stringify([room, deck]);
    });
    if (new Set(final).size !== 1)
      throw Error("split " + JSON.stringify(final));
    traffic = 0;
    let renders = 0;
    for (const e of nodes) {
      e.subscribe(() => renders++);
      e["tick"]();
    }
    drain(2000);
    if (queue.length || traffic || renders)
      throw Error(
        "not quiet " +
          JSON.stringify({ traffic, renders, queued: queue.length }),
      );
  } finally {
    choose.mockRestore();
    uuid.mockRestore();
    nodes.forEach((e) => e.stop());
  }
}
