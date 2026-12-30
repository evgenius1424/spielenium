import type { Engine } from "../core/engine";
import type {
  Deck,
  Link,
  LinkHandlers,
  RoomState,
  Store,
  StoredDeck,
} from "../core/types";

export class Hub {
  readonly transfers: string[] = [];
  private readonly online = new Map<string, LinkHandlers>();
  private readonly known = new Map<string, LinkHandlers>();

  link(id: string): Link {
    return {
      start: (handlers) => {
        this.known.set(id, handlers);
        this.connect(id);
      },
      send: (message, peerId) => {
        if (!this.online.has(id)) return;
        const copy = structuredClone(message);
        for (const [other, handlers] of this.online) {
          if (other === id || (peerId && other !== peerId)) continue;
          queueMicrotask(() => handlers.onMessage(id, copy));
        }
      },
      sendBlob: async (hash, blob, peerId) => {
        this.transfers.push(hash);
        queueMicrotask(() => this.online.get(peerId)?.onBlob(id, hash, blob));
      },
      probe: () => this.connect(id),
      close: () => this.disconnect(id),
    };
  }

  connect(id: string): void {
    const handlers = this.known.get(id);
    if (!handlers || this.online.has(id)) return;
    const others = [...this.online];
    this.online.set(id, handlers);
    for (const [other, otherHandlers] of others) {
      handlers.onJoin(other);
      otherHandlers.onJoin(id);
    }
  }

  disconnect(id: string): void {
    const handlers = this.online.get(id);
    this.online.delete(id);
    for (const [other, otherHandlers] of this.online) {
      handlers?.onLeave(other);
      otherHandlers.onLeave(id);
    }
  }
}

export function memoryStore(): Store {
  const decks = new Map<string, StoredDeck>();
  const rooms = new Map<string, RoomState>();
  const blobs = new Map<string, Blob>();
  return {
    loadDecks: async () => [...decks.values()],
    saveDeck: async (deck: Deck, usedAt) =>
      void decks.set(deck.id, { deck, usedAt }),
    deleteDeck: async (id) => void decks.delete(id),
    loadRoom: async (key) => rooms.get(key),
    saveRoom: async (key, state) => void rooms.set(key, state),
    blobKeys: async () => [...blobs.keys()],
    getBlob: async (hash) => blobs.get(hash),
    putBlob: async (hash, blob) => void blobs.set(hash, blob),
    deleteBlobs: async (hashes) => hashes.forEach((hash) => blobs.delete(hash)),
  };
}

export async function settle(): Promise<void> {
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 5));
}

export function liveLabel(engine: Engine): string | undefined {
  const { deck, room } = engine.getSnapshot();
  return deck?.items.find((item) => item.id === room.live)?.label;
}
