import { expect, it, vi } from "vitest";
import { Hub, memoryStore, settle } from "../test/fakes";
import { Engine, MAX_PARALLEL_BLOBS } from "./engine";
import { hashBlob } from "./ids";
import { createLink } from "./links";
import type { Item, Link, LinkHandlers, Message } from "./types";

it("preempts a full queue then completes from the surviving source", async () => {
  const blobs = new Map<string, Blob>(),
    items: Item[] = [];
  for (let i = 0; i < 8; i++) {
    const blob = new Blob([String(i)]),
      hash = await hashBlob(blob);
    blobs.set(hash, blob);
    items.push({
      id: String(i),
      label: String(i),
      kind: "image",
      media: { hash, size: 1, type: "image/png" },
    });
  }
  for (let seed = 1; seed <= 12; seed++) {
    const pick = random(seed);
    const hub = new Hub();
    let receiver!: LinkHandlers;
    const delayed: { hash: string; finish: () => void }[] = [];
    const order = pick(2) ? ["a", "b"] : ["b", "a"];
    const nodes = [...order, "tv"].map((id) => {
      const link = hub.link(id);
      const wrapped: Link = {
        ...link,
        start: (h) => {
          if (id === "tv") receiver = h;
          link.start(h);
        },
        sendBlob: async (hash, bytes, target) => {
          const copy = bytes.slice(0, bytes.size, bytes.type);
          delayed.push({
            hash,
            finish: () => {
              if (target === "tv") receiver.onBlob(id, hash, copy);
            },
          });
        },
      };
      return new Engine({
        role: id === "tv" ? "display" : "remote",
        code: "ABCDEF",
        writer: id,
        links: [wrapped],
        store: memoryStore(),
      });
    });
    const [first, second, screen] = nodes as [Engine, Engine, Engine];
    try {
      for (const source of [first, second]) {
        await source.start();
        await source.addItems(items, blobs);
      }
      await settle();
      await screen.start();
      await settle();
      expect(screen["inflight"].size, "seed " + seed).toBe(MAX_PARALLEL_BLOBS);
      const urgent = items[4 + pick(4)]!;
      receiver.onProgress(items[0]!.media!.hash, order[0]!);
      screen.show(urgent.id);
      await settle();
      expect(screen["inflight"].size).toBe(4);
      expect(screen["inflight"].get(urgent.media!.hash)?.peer).toBe(
        "0/" + order[0],
      );
      first.stop();
      await settle();
      expect(screen["inflight"].get(urgent.media!.hash)?.peer).toBe(
        "0/" + order[1],
      );
      for (let turn = 0; turn < 20; turn++) {
        while (delayed.length) {
          const msg = delayed.splice(pick(delayed.length), 1)[0]!;
          msg.finish();
          if (pick(3) === 0) msg.finish();
          expect(screen["inflight"].size).toBeLessThanOrEqual(4);
        }
        await settle();
        if (screen.getSnapshot().have === items.length) break;
      }
      expect(screen.getSnapshot().have, "seed " + seed).toBe(items.length);
      for (const [hash] of blobs)
        expect(await hashBlob((await screen.getBlob(hash))!)).toBe(hash);
      expect(screen.getSnapshot().room.live).toBe(urgent.id);
      expect(delayed).toHaveLength(0);
    } finally {
      nodes.forEach((n) => n.stop());
    }
  }
}, 30000);

it("keeps delivering commands from the awake phone during probes", async () => {
  const pick = random(19);
  for (const sleeping of ["a", "b"]) {
    const awake = sleeping === "a" ? "b" : "a";
    let joined!: (e: { peerId: string }) => void;
    let receive!: (data: Message, event: { peerId: string }) => void;
    const leave = vi.fn(async () => {});
    const join = vi.fn(() => ({
      getPeers: () => ({ a: {}, b: {} }),
      leave,
      ping: async (id: string) => {
        if (id === sleeping) throw Error("asleep");
        return 1;
      },
      makeAction: (name: string) => ({
        send: async () => {},
        onMessage: (f: typeof receive) => {
          if (name === "msg") receive = f;
        },
        onReceiveProgress: () => {},
      }),
      onPeerJoin: (f: typeof joined) => {
        joined = f;
      },
      onPeerLeave: () => {},
    }));
    const link = createLink(
      join as unknown as Parameters<typeof createLink>[0],
      [],
      "ABCDEF",
    );
    const display = new Engine({
      code: "ABCDEF",
      role: "display",
      store: memoryStore(),
      links: [link],
    });
    const phone = new Engine({
      code: "ABCDEF",
      role: "remote",
      store: memoryStore(),
      links: [
        {
          ...new Hub().link(awake),
          send: (m) =>
            receive(JSON.parse(JSON.stringify(m)), { peerId: awake }),
          start: () => {},
        },
      ],
    });
    try {
      await display.start();
      await settle();
      joined({ peerId: sleeping });
      joined({ peerId: awake });
      await phone.start();
      const words = ["one", "two", "three"].map((id): Item => ({
        kind: "text",
        id,
        label: id,
      }));
      await phone.addItems(words, new Map());
      const now = Date.now();
      const clock = vi.spyOn(Date, "now");
      for (let i = 1; i <= 12; i++) {
        clock.mockReturnValue(now + i * 70000);
        display["tick"]();
        const id = words[pick(words.length)]!.id;
        phone.show(id);
        await settle();
        expect(display.getSnapshot()).toMatchObject({
          linked: true,
          room: { live: id },
        });
        expect(leave).not.toHaveBeenCalled();
        expect(join).toHaveBeenCalledOnce();
      }
    } finally {
      vi.restoreAllMocks();
      phone.stop();
      display.stop();
    }
  }
});
function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 2 ** 32);
  };
}
