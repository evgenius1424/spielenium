import { expect, it } from "vitest";

import { memoryStore } from "../test/fakes";
import { Engine } from "./engine";
import type { LinkHandlers } from "./types";

const SEEDS = 100;
const EDITS = 25;
const MAX_DELIVERIES = 1_000;

it("stops resending once concurrent edits have settled", async () => {
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const { undelivered, decks } = await editTogether(seed);
    expect(undelivered, `seed ${seed}`).toBe(0);
    expect(new Set(decks).size, `seed ${seed}`).toBe(1);
  }
});

async function editTogether(seed: number) {
  const pick = random(seed);
  const wire = new SerializedWire(pick);
  const engines = ["a", "b", "c"].map((id) => wire.open(id));
  for (const engine of engines) await engine.start();
  wire.connect();

  for (let edit = 0; edit < EDITS; edit += 1) {
    const engine = engines[pick(engines.length)]!;
    const { deck } = engine.getSnapshot();
    const item = deck?.items[pick(deck.items.length)];
    const action = pick(5);
    if (!deck || action < 2) {
      const id = `item ${edit}`;
      await engine.addItems([{ kind: "text", id, label: id }], new Map());
    } else if (action === 2) engine.renameDeck(deck.id, `deck ${edit}`);
    else if (item && action === 3) engine.renameItem(item.id, `label ${edit}`);
    else if (item) engine.removeItems([item.id]);
    wire.deliver(pick(8));
  }

  wire.deliver(MAX_DELIVERIES);
  engines.forEach((engine) => engine.stop());
  return {
    undelivered: wire.size,
    decks: engines.map((engine) => JSON.stringify(engine.getSnapshot().deck)),
  };
}

class SerializedWire {
  private readonly handlers = new Map<string, LinkHandlers>();
  private readonly channels = new Map<string, (() => void)[]>();

  constructor(private readonly pick: (count: number) => number) {}

  get size(): number {
    return this.busy().reduce((total, channel) => total + channel.length, 0);
  }

  open(id: string): Engine {
    return new Engine({
      code: "ABCDEF",
      role: "remote",
      store: memoryStore(),
      deviceId: id,
      writer: id,
      links: [
        {
          start: (handlers) => void this.handlers.set(id, handlers),
          send: (message, target) => {
            const text = JSON.stringify(message);
            for (const [peer, { onMessage }] of this.handlers) {
              if (peer === id || (target && target !== peer)) continue;
              const channel = this.channels.get(`${id}>${peer}`) ?? [];
              channel.push(() => onMessage(id, JSON.parse(text)));
              this.channels.set(`${id}>${peer}`, channel);
            }
          },
          sendBlob: async () => {},
          probe: () => {},
          close: () => {},
        },
      ],
    });
  }

  connect(): void {
    for (const [id, { onJoin }] of this.handlers)
      for (const peer of this.handlers.keys()) if (peer !== id) onJoin(peer);
  }

  deliver(limit: number): void {
    for (let left = limit; left > 0; left -= 1) {
      const busy = this.busy();
      if (busy.length === 0) return;
      busy[this.pick(busy.length)]!.shift()!();
    }
  }

  private busy(): (() => void)[][] {
    return [...this.channels.values()].filter((channel) => channel.length > 0);
  }
}

function random(seed: number): (count: number) => number {
  let state = seed;
  return (count) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * count) / 2 ** 32);
  };
}
