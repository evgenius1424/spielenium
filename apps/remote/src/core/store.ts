import { createStore, del, delMany, entries, get, keys, set } from "idb-keyval";

import type { RoomState, Store, StoredDeck } from "./types";

type Bytes = { buffer: ArrayBuffer; type: string };

export function createBrowserStore(): Store {
  const decks = resilient<StoredDeck>("spielenium-decks");
  const rooms = resilient<RoomState>("spielenium-rooms");
  const blobs = resilient<Bytes>("spielenium-blobs");
  void navigator.storage?.persist?.().catch(() => false);

  return {
    loadDecks: async () => (await decks.entries()).map(([, value]) => value),
    saveDeck: (deck, usedAt) => decks.set(deck.id, { deck, usedAt }),
    deleteDeck: (id) => decks.delete([id]),
    loadRoom: (key) => rooms.get(key),
    saveRoom: (key, state) => rooms.set(key, state),
    blobKeys: () => blobs.keys(),
    getBlob: async (hash) => {
      const bytes = await blobs.get(hash);
      return bytes && new Blob([bytes.buffer], { type: bytes.type });
    },
    putBlob: async (hash, blob) =>
      blobs.set(hash, { buffer: await blob.arrayBuffer(), type: blob.type }),
    deleteBlobs: (hashes) => blobs.delete(hashes),
  };
}

function resilient<T>(name: string) {
  const memory = new Map<string, T>();
  const database = open(name);

  return {
    async get(key: string): Promise<T | undefined> {
      if (memory.has(key)) return memory.get(key);
      if (!database) return undefined;
      return get<T>(key, database).catch(() => undefined);
    },
    async set(key: string, value: T): Promise<void> {
      try {
        if (!database) throw new Error("storage unavailable");
        await set(key, value, database);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    async delete(ids: string[]): Promise<void> {
      ids.forEach((id) => memory.delete(id));
      if (!database || ids.length === 0) return;
      const removal =
        ids.length === 1 ? del(ids[0]!, database) : delMany(ids, database);
      await removal.catch(() => undefined);
    },
    async keys(): Promise<string[]> {
      const stored = database
        ? await keys<string>(database).catch(() => [])
        : [];
      return [...new Set([...stored, ...memory.keys()])];
    },
    async entries(): Promise<[string, T][]> {
      return database
        ? entries<string, T>(database).catch(() => [])
        : [...memory.entries()];
    },
  };
}

function open(name: string) {
  try {
    return createStore(name, "items");
  } catch {
    return null;
  }
}
