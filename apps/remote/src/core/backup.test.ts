import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { BACKUP_MANIFEST, createBackup, readBackup, safeName } from "./backup";
import { hashBlob } from "./ids";
import { importFiles } from "./import";
import type { RestoredDeck } from "./backup";
import type { Deck, Item } from "./types";

describe("backups", () => {
  it("restores names, categories, order and files", async () => {
    const { deck, blobs } = await sampleDeck();
    const { blob, saved, missing } = await createBackup(
      [deck, { ...deck, id: "b", name: "Second" }],
      async (hash) => blobs.get(hash),
    );
    expect([saved, missing]).toEqual([10, 0]);

    const { restored, result } = await restore([
      new File([blob], "backup.zip"),
    ]);
    expect(result).toMatchObject({ added: 0, restored: 10, failed: 0 });
    expect(restored.map(({ name }) => name)).toEqual(["Party: 1/2", "Second"]);
    for (const { items, blobs: files } of restored) {
      expect(items.map(withoutId)).toEqual(deck.items.map(withoutId));
      for (const { media } of items) {
        if (!media) continue;
        expect(await hashBlob(files.get(media.hash)!)).toBe(media.hash);
      }
    }
    expect(restored[0]!.items[0]!.id).not.toBe(deck.items[0]!.id);
  });

  it("keeps the ZIP readable by hand and safe to unpack", async () => {
    const { deck, blobs } = await sampleDeck();
    const { blob } = await createBackup([deck], async (hash) =>
      blobs.get(hash),
    );
    const paths = Object.keys(
      unzipSync(new Uint8Array(await blob.arrayBuffer())),
    );
    expect(paths).toEqual([
      "decks/Party 1 2/Big cats/Лев.jpg",
      expect.stringMatching(/^previews\/[0-9a-f]{64}\.webp$/),
      "decks/Party 1 2/Big cats/Лев (2).jpg",
      "decks/Party 1 2/etc passwd.mov",
      BACKUP_MANIFEST,
    ]);
    expect(safeName("...")).toBe("Untitled");
  });

  it("restores the folder a computer unpacked", async () => {
    const { deck, blobs } = await sampleDeck();
    const { blob } = await createBackup([deck], async (hash) =>
      blobs.get(hash),
    );
    const files = Object.entries(
      unzipSync(new Uint8Array(await blob.arrayBuffer())),
    ).map(([path, bytes]) => {
      const file = new File(
        [bytes as Uint8Array<ArrayBuffer>],
        path.split("/").pop()!,
      );
      Object.defineProperty(file, "webkitRelativePath", {
        value: `My backup/${path}`.normalize("NFD"),
      });
      return file;
    });
    const { restored, result } = await restore(files);
    expect(result).toMatchObject({ added: 0, restored: 5, failed: 0 });
    expect(restored[0]!.items.map(withoutId)).toEqual(
      deck.items.map(withoutId),
    );
  });

  it("counts files the device doesn't hold", async () => {
    const { deck } = await sampleDeck();
    const { blob, saved, missing } = await createBackup(
      [deck],
      async () => undefined,
    );
    expect([saved, missing]).toEqual([2, 3]);
    const { restored } = await restore([new File([blob], "backup.zip")]);
    expect(restored[0]!.items.map(({ label }) => label)).toEqual([
      "Zebra",
      "Online",
    ]);
  });

  it("rejects a backup from a newer version", async () => {
    const blob = new Blob(['{"version":2,"decks":[]}']);
    await expect(readBackup([{ path: BACKUP_MANIFEST, blob }])).rejects.toThrow(
      "Unsupported backup",
    );
  });
});

async function sampleDeck() {
  const blobs = new Map<string, Blob>();
  const keep = async (text: string, type: string) => {
    const blob = new Blob([text], { type });
    const hash = await hashBlob(blob);
    blobs.set(hash, blob);
    return { hash, type, size: blob.size };
  };
  const thumb = await keep("small", "image/webp");
  const items: Item[] = [
    { id: "1", kind: "text", label: "Zebra", group: "Words" },
    {
      id: "2",
      kind: "image",
      label: "Лев",
      group: "Big cats",
      media: await keep("lion", "image/jpeg"),
      thumb,
    },
    {
      id: "3",
      kind: "image",
      label: "Лев",
      group: "Big cats",
      media: await keep("other lion", "image/jpeg"),
      thumb,
    },
    {
      id: "4",
      kind: "video",
      label: "../etc/passwd",
      media: await keep("clip", "video/quicktime"),
    },
    { id: "5", kind: "image", label: "Online", url: "https://x.dev/cat.jpg" },
  ];
  const deck: Deck = {
    id: "a",
    name: "Party: 1/2",
    clock: { n: 1, by: "phone" },
    items,
  };
  return { deck, blobs };
}

async function restore(files: File[]) {
  const restored: RestoredDeck[] = [];
  const result = await importFiles(
    files,
    {
      add: async () => undefined,
      restore: async (decks) => void restored.push(...decks),
    },
    () => undefined,
  );
  return { restored, result };
}

function withoutId(item: Item) {
  return { ...item, id: undefined };
}
