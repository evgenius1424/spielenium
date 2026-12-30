import { afterEach, describe, expect, it, vi } from "vitest";

import { Hub, liveLabel, memoryStore, settle } from "../test/fakes";
import { Engine } from "./engine";
import { hashBlob } from "./ids";
import type { Item, Role, Store } from "./types";

const running: Engine[] = [];

afterEach(() => running.splice(0).forEach((engine) => engine.stop()));

describe("Engine", () => {
  it("copies the deck and its files to the screen, then mirrors the choice", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    await addPictures(phone, 100);
    const screen = await open(hub, "display");
    await settle();

    await vi.waitFor(() =>
      expect(screen.getSnapshot()).toMatchObject({ have: 100, total: 100 }),
    );
    phone.show(itemId(phone, 42));
    await settle();
    expect(liveLabel(screen)).toBe("picture 42");
  });

  it("fetches the chosen picture before the rest of the deck", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    await addPictures(phone, 50);
    phone.show(itemId(phone, 30));
    await open(hub, "display");
    await settle();

    const wanted = phone.getSnapshot().deck!.items[30]!.media!.hash;
    expect(hub.transfers[0]).toBe(wanted);
  });

  it("applies only the latest choice made while disconnected", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    const screen = await open(hub, "display");
    await addPictures(phone, 5);
    phone.show(itemId(phone, 0));
    await settle();

    hub.disconnect("remote");
    phone.show(itemId(phone, 1));
    phone.show(itemId(phone, 3));
    await settle();
    expect(liveLabel(screen)).toBe("picture 0");

    hub.connect("remote");
    await settle();
    expect(liveLabel(screen)).toBe("picture 3");
  });

  it("restores the screen from its own storage with no phone around", async () => {
    const hub = new Hub();
    const store = memoryStore();
    const phone = await open(hub, "remote");
    const screen = await open(hub, "display", store);
    await addPictures(phone, 4);
    phone.show(itemId(phone, 2));
    await settle();
    screen.stop();

    const restarted = await open(new Hub(), "display", store);
    expect(liveLabel(restarted)).toBe("picture 2");
    expect(restarted.getSnapshot()).toMatchObject({ have: 4, total: 4 });
  });

  it("brings the phone's own deck to a brand new screen", async () => {
    const store = memoryStore();
    const before = await open(new Hub(), "remote", store);
    await addPictures(before, 3);
    before.stop();

    const hub = new Hub();
    const phone = await open(hub, "remote", store, "OTHER2");
    const screen = await open(hub, "display");
    await settle();
    expect(screen.getSnapshot().deck?.items).toHaveLength(3);
    expect(phone.getSnapshot().deck?.items).toHaveLength(3);
  });

  it("lets a second phone take over a running room without losing its deck", async () => {
    const hub = new Hub();
    const first = await open(hub, "remote");
    await open(hub, "display");
    await addPictures(first, 3);
    first.show(itemId(first, 1));
    await settle();

    const store = memoryStore();
    const elsewhere = await open(new Hub(), "remote", store, "OTHER2");
    await addPictures(elsewhere, 7);
    elsewhere.stop();
    const second = await open(hub, "remote", store, "ROOM22", "second");
    await settle();

    expect(liveLabel(second)).toBe("picture 1");
    expect(second.getSnapshot().decks).toHaveLength(2);
  });

  it("sends content added on the screen to the phone", async () => {
    const hub = new Hub();
    const screen = await open(hub, "display");
    await addPictures(screen, 10);
    const phone = await open(hub, "remote");
    await vi.waitFor(() =>
      expect(phone.getSnapshot()).toMatchObject({ have: 10, total: 10 }),
    );
    phone.show(itemId(phone, 7));
    await settle();
    expect(liveLabel(screen)).toBe("picture 7");
  });

  it("keeps the screen's content when a phone brings an older deck", async () => {
    const store = memoryStore();
    const before = await open(new Hub(), "remote", store, "OTHER2", "zz");
    await addPictures(before, 3);
    before.stop();

    const hub = new Hub();
    const screen = await open(hub, "display");
    await addPictures(screen, 5);
    const phone = await open(hub, "remote", store, "ROOM22", "zz");
    await settle();
    expect(screen.getSnapshot().deck?.items).toHaveLength(5);
    expect(phone.getSnapshot().deck?.items).toHaveLength(5);
    expect(phone.getSnapshot().decks).toHaveLength(2);
  });

  it("merges first additions made on both sides while apart", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    const screen = await open(hub, "display");
    hub.disconnect("remote");
    await addPictures(phone, 3);
    await addPictures(screen, 4);
    hub.connect("remote");
    await settle();
    expect(phone.getSnapshot().deck?.items).toHaveLength(7);
    expect(screen.getSnapshot().deck?.items).toHaveLength(7);
  });

  it("merges removals, renames and additions made while apart", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    const screen = await open(hub, "display");
    await addPictures(phone, 4);
    hub.disconnect("remote");
    phone.removeItems([itemId(phone, 0)]);
    phone.renameItem(itemId(phone, 0), "renamed");
    phone.renameDeck(phone.getSnapshot().deck!.id, "Party");
    for (let round = 1; round < 6; round += 1) await addPictures(screen, round);
    hub.connect("remote");
    await settle();

    for (const engine of [phone, screen]) {
      const deck = engine.getSnapshot().deck!;
      const labels = deck.items.map((item) => item.label);
      expect(deck.name).toBe("Party");
      expect(labels).toHaveLength(8);
      expect(labels).toContain("renamed");
    }
  });

  it("opens a room as a screen from what the same browser held as a remote", async () => {
    const hub = new Hub();
    const store = memoryStore();
    const phone = await open(hub, "remote", store);
    await addPictures(phone, 3);
    phone.show(itemId(phone, 1));
    await settle();
    phone.stop();

    const screen = await open(new Hub(), "display", store);
    expect(liveLabel(screen)).toBe("picture 1");
    expect(screen.getSnapshot()).toMatchObject({ have: 3, total: 3 });
  });

  it("brings removed items back in place on every device", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    const screen = await open(hub, "display");
    await addPictures(phone, 5);
    phone.show(itemId(phone, 1));
    const removal = phone.removeItems([itemId(phone, 1), itemId(phone, 3)])!;
    await settle();
    expect(screen.getSnapshot().deck!.items).toHaveLength(3);
    expect(screen.getSnapshot().room.live).toBeNull();

    phone.undoRemoval(removal);
    await settle();
    for (const engine of [phone, screen]) {
      const { deck, room } = engine.getSnapshot();
      expect(deck!.items.map((item) => item.label)).toEqual(
        [0, 1, 2, 3, 4].map((index) => `picture ${index}`),
      );
      expect(room.played).toContain(deck!.items[1]!.id);
    }
  });

  it("rejects a file whose content does not match its name", async () => {
    const hub = new Hub();
    const phone = await open(hub, "remote");
    const fake: Item = {
      id: "x",
      kind: "image",
      label: "x",
      media: { hash: "0".repeat(64), type: "image/png", size: 1 },
    };
    await phone.addItems([fake], new Map([["0".repeat(64), new Blob(["no"])]]));
    const screen = await open(hub, "display");
    await settle();
    expect(screen.getSnapshot()).toMatchObject({ have: 0, total: 1 });
  });

  it("goes through every item once before repeating in random mode", async () => {
    const phone = await open(new Hub(), "remote");
    await addPictures(phone, 20);
    for (let turn = 0; turn < 20; turn += 1) phone.random();
    expect(new Set(phone.getSnapshot().room.played).size).toBe(20);
  });
});

async function open(
  hub: Hub,
  role: Role,
  store: Store = memoryStore(),
  code = "ROOM22",
  id: string = role,
): Promise<Engine> {
  const engine = new Engine({
    code,
    role,
    store,
    deviceId: id,
    links: [hub.link(id)],
  });
  running.push(engine);
  await engine.start();
  await settle();
  return engine;
}

async function addPictures(engine: Engine, count: number): Promise<void> {
  const blobs = new Map<string, Blob>();
  const items: Item[] = [];
  for (let index = 0; index < count; index += 1) {
    const blob = new Blob([`${engine.deviceId}-${index}`], {
      type: "image/png",
    });
    const hash = await hashBlob(blob);
    blobs.set(hash, blob);
    items.push({
      id: `${engine.deviceId}-${index}`,
      kind: "image",
      label: `picture ${index}`,
      media: { hash, type: blob.type, size: blob.size },
    });
  }
  await engine.addItems(items, blobs);
  await settle();
}

function itemId(engine: Engine, index: number): string {
  return engine.getSnapshot().deck!.items[index]!.id;
}
