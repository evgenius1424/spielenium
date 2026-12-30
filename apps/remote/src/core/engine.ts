import { mergeDecks } from "./deck";
import type { RestoredDeck } from "./backup";
import { isNewer } from "./clock";
import { createId, hashBlob } from "./ids";
import type {
  Clock,
  Deck,
  Item,
  Link,
  Message,
  Role,
  RoomState,
  Status,
  Store,
  StoredDeck,
} from "./types";

export const DISPLAY_DECK_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_PARALLEL_BLOBS = 4;
export const BLOB_STALL_MS = 8_000;
export const TICK_MS = 2_000;
export const MAX_REMOTE_MEDIA_BYTES = 50 * 1024 * 1024;

const LACK_RETRY_MS = 5_000;
const WATCHDOG_MIN_MS = 12_000;
const WATCHDOG_MAX_MS = 60_000;

export type Peer = { key: string; status: Status | null };

export type Snapshot = {
  ready: boolean;
  room: RoomState;
  deck: Deck | null;
  decks: { id: string; name: string; count: number }[];
  devices: Status[];
  self: Status;
  linked: boolean;
  have: number;
  total: number;
  stored: number;
};

export type Removal = {
  deckId: string;
  entries: { item: Item; index: number; wasPlayed: boolean }[];
};

export type EngineOptions = {
  code: string;
  role: Role;
  store: Store;
  links: Link[];
  deviceId?: string;
  verify?: (hash: string, blob: Blob) => Promise<boolean>;
};

type LinkedPeer = {
  link: Link;
  peerId: string;
  status: Status | null;
  lacks: Map<string, number>;
};

export class Engine {
  readonly code: string;
  readonly role: Role;
  readonly deviceId: string;

  private readonly store: Store;
  private readonly links: Link[];
  private readonly verify: (hash: string, blob: Blob) => Promise<boolean>;
  private readonly listeners = new Set<() => void>();
  private readonly peers = new Map<string, LinkedPeer>();
  private readonly decks = new Map<string, StoredDeck>();
  private readonly held = new Set<string>();
  private readonly inflight = new Map<string, { peer: string; at: number }>();
  private readonly blobWaiters = new Map<string, Set<() => void>>();

  private room: RoomState = emptyRoom();
  private ready = false;
  private outcome: Pick<Status, "showing" | "needsTap" | "failed"> = {
    showing: null,
    needsTap: false,
    failed: null,
  };
  private snapshot: Snapshot = this.buildSnapshot();
  private ticker?: ReturnType<typeof setInterval>;
  private lastStatus = "";
  private aloneSince = Date.now();
  private watchdogMs = WATCHDOG_MIN_MS;

  constructor(options: EngineOptions) {
    this.code = options.code;
    this.role = options.role;
    this.store = options.store;
    this.links = options.links;
    this.deviceId = options.deviceId ?? createId();
    this.verify =
      options.verify ?? (async (hash, blob) => (await hashBlob(blob)) === hash);
  }

  async start(): Promise<void> {
    await this.restore();
    this.ready = true;
    this.emit();
    this.links.forEach((link, index) => {
      link.start({
        onJoin: (id) => this.handleJoin(`${index}/${id}`, link, id),
        onLeave: (id) => this.handleLeave(`${index}/${id}`),
        onMessage: (id, message) =>
          this.handleMessage(`${index}/${id}`, message),
        onBlob: (_id, hash, blob) => void this.handleBlob(hash, blob),
        onProgress: (hash) => this.touch(hash),
      });
    });
    this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    clearInterval(this.ticker);
    this.links.forEach((link) => link.close());
    this.peers.clear();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  probe = (): void => this.links.forEach((link) => link.probe());

  show(itemId: string): void {
    this.updateRoom({
      live: itemId,
      blank: false,
      paused: false,
      played: this.room.played.includes(itemId)
        ? this.room.played
        : [...this.room.played, itemId],
    });
  }

  step(direction: 1 | -1, order: string[] = this.itemIds()): void {
    if (order.length === 0) return;
    const index = this.room.live ? order.indexOf(this.room.live) : -1;
    const start = index === -1 && direction === -1 ? 0 : index;
    const next = order[(start + direction + order.length) % order.length];
    if (next) this.show(next);
  }

  random(pool: string[] = this.itemIds()): void {
    const fresh = pool.filter((id) => !this.room.played.includes(id));
    const candidates = (fresh.length > 0 ? fresh : pool).filter(
      (id) => id !== this.room.live,
    );
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) this.show(pick);
  }

  setBlank(blank: boolean): void {
    this.updateRoom({ blank });
  }

  setPaused(paused: boolean): void {
    this.updateRoom({ paused });
  }

  togglePlayed(itemId: string): void {
    const played = this.room.played.includes(itemId)
      ? this.room.played.filter((id) => id !== itemId)
      : [...this.room.played, itemId];
    this.updateRoom({ played });
  }

  resetPlayed(): void {
    const ids = new Set(this.itemIds());
    this.updateRoom({
      played: this.room.played.filter((id) => !ids.has(id)),
    });
  }

  present(deckId: string): void {
    const stored = this.decks.get(deckId);
    if (!stored) return;
    this.persistDeck(stored.deck);
    this.broadcast({ t: "deck", deck: stored.deck });
    this.updateRoom({ deckId, live: null, blank: false, paused: false });
  }

  createDeck(name: string, id = createId()): string {
    const deck: Deck = {
      id,
      name,
      owner: this.browserId,
      clock: this.nextClock(null),
      items: [],
    };
    this.persistDeck(deck);
    this.present(deck.id);
    return deck.id;
  }

  async addItems(items: Item[], blobs: Map<string, Blob>): Promise<void> {
    await this.keepBlobs(blobs);
    const deckId =
      this.currentDeck()?.id ?? this.createDeck("My deck", this.firstDeckId());
    this.editDeck(deckId, (deck) => {
      const known = new Set(deck.items.map(contentKey));
      const fresh = items.filter((item) => !known.has(contentKey(item)));
      return { ...deck, items: [...deck.items, ...fresh] };
    });
  }

  exportDecks(scope: "deck" | "all"): Deck[] {
    const current = this.currentDeck();
    const others = this.recentDecks()
      .map(({ deck }) => deck)
      .filter(({ id }) => id !== current?.id);
    return [...(current ? [current] : []), ...(scope === "all" ? others : [])];
  }

  async restoreDecks(restored: RestoredDeck[]): Promise<void> {
    const ids: string[] = [];
    for (const { name, items, blobs } of restored) {
      await this.keepBlobs(blobs);
      const isTaken = [...this.decks.values()].some(
        ({ deck }) => deck.name === name,
      );
      const deck: Deck = {
        id: createId(),
        name: isTaken ? `${name} (restored)` : name,
        owner: this.browserId,
        clock: this.nextClock(null),
        items,
      };
      this.persistDeck(deck);
      ids.push(deck.id);
    }
    if (ids[0]) this.present(ids[0]);
  }

  removeItems(itemIds: string[]): Removal | null {
    const deck = this.currentDeck();
    const gone = new Set(itemIds);
    const entries = (deck?.items ?? []).flatMap((item, index) =>
      gone.has(item.id)
        ? [{ item, index, wasPlayed: this.room.played.includes(item.id) }]
        : [],
    );
    if (!deck || entries.length === 0) return null;
    this.editDeck(deck.id, (current) => ({
      ...current,
      items: current.items.filter((item) => !gone.has(item.id)),
      removed: [
        ...(current.removed ?? []),
        ...entries.map(({ item }) => item.id),
      ],
    }));
    if (this.room.live && gone.has(this.room.live)) {
      this.updateRoom({ live: null });
    }
    return { deckId: deck.id, entries };
  }

  undoRemoval({ deckId, entries }: Removal): void {
    const restored = entries.map((entry) => ({
      ...entry,
      item: { ...entry.item, id: createId() },
    }));
    this.editDeck(deckId, (deck) => {
      const items = [...deck.items];
      restored.forEach(({ item, index }) => items.splice(index, 0, item));
      return { ...deck, items };
    });
    const played = restored.filter(({ wasPlayed }) => wasPlayed);
    if (played.length > 0) {
      this.updateRoom({
        played: [...this.room.played, ...played.map(({ item }) => item.id)],
      });
    }
  }

  renameItem(itemId: string, label: string): void {
    const deck = this.currentDeck();
    if (!deck || !label.trim()) return;
    this.editDeck(deck.id, (current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              label: label.trim(),
              edited: this.nextClock(current.clock),
            }
          : item,
      ),
    }));
  }

  renameDeck(deckId: string, name: string): void {
    if (name.trim()) {
      this.editDeck(deckId, (deck) => ({
        ...deck,
        name: name.trim(),
        named: this.nextClock(deck.clock),
      }));
    }
  }

  async deleteDeck(deckId: string): Promise<void> {
    this.decks.delete(deckId);
    await this.store.deleteDeck(deckId);
    if (this.room.deckId === deckId) {
      this.updateRoom({ deckId: null, live: null, blank: false });
    }
    await this.collectGarbage();
    this.emit();
  }

  report(
    patch: Partial<Pick<Status, "showing" | "needsTap" | "failed">>,
  ): void {
    this.outcome = { ...this.outcome, ...patch };
    this.shareStatus();
    this.emit();
  }

  async getBlob(hash: string): Promise<Blob | undefined> {
    return this.held.has(hash) ? this.store.getBlob(hash) : undefined;
  }

  onBlob(hash: string, callback: () => void): () => void {
    const waiters = this.blobWaiters.get(hash) ?? new Set();
    waiters.add(callback);
    this.blobWaiters.set(hash, waiters);
    return () => waiters.delete(callback);
  }

  private async keepBlobs(blobs: Map<string, Blob>): Promise<void> {
    await Promise.all(
      Array.from(blobs, async ([hash, blob]) => {
        await this.store.putBlob(hash, blob);
        this.held.add(hash);
      }),
    );
  }

  private get browserId(): string {
    return this.deviceId.split(":")[0]!;
  }

  private firstDeckId(): string {
    return this.room.clock.n === 0 ? `first-${this.code}` : createId();
  }

  private get roomKey(): string {
    return `${this.role}:${this.code}`;
  }

  private get siblingRoomKey(): string {
    return `${this.role === "display" ? "remote" : "display"}:${this.code}`;
  }

  private async restore(): Promise<void> {
    const keys = await this.store.blobKeys();
    const [stored, own, sibling] = await Promise.all([
      this.store.loadDecks(),
      this.store.loadRoom(this.roomKey),
      this.store.loadRoom(this.siblingRoomKey),
    ]);
    const room =
      own && sibling && isNewer(sibling.clock, own.clock)
        ? sibling
        : (own ?? sibling);
    keys.forEach((key) => this.held.add(key));
    stored.forEach((entry) => this.decks.set(entry.deck.id, entry));
    if (room) this.room = room;
    if (this.role === "display") await this.dropStaleDecks();
    await this.collectGarbage();
    const recent = this.recentDecks()[0];
    if (!room && this.role === "remote" && recent) {
      this.room = {
        ...emptyRoom(),
        clock: { n: 0, by: this.deviceId },
        deckId: recent.deck.id,
      };
    }
  }

  private async dropStaleDecks(): Promise<void> {
    const cutoff = Date.now() - DISPLAY_DECK_TTL_MS;
    const stale = [...this.decks.values()].filter(
      ({ deck, usedAt }) =>
        usedAt < cutoff &&
        deck.id !== this.room.deckId &&
        deck.owner !== this.browserId,
    );
    for (const { deck } of stale) {
      this.decks.delete(deck.id);
      await this.store.deleteDeck(deck.id);
    }
  }

  private async collectGarbage(): Promise<void> {
    const used = new Set(
      [...this.decks.values()].flatMap(({ deck }) => deckHashes(deck)),
    );
    const orphans = [...this.held].filter((hash) => !used.has(hash));
    orphans.forEach((hash) => this.held.delete(hash));
    await this.store.deleteBlobs(orphans);
  }

  private handleJoin(key: string, link: Link, peerId: string): void {
    this.peers.set(key, { link, peerId, status: null, lacks: new Map() });
    this.watchdogMs = WATCHDOG_MIN_MS;
    link.send(
      {
        t: "sync",
        state: this.room,
        deck: this.currentDeck(),
        status: this.buildStatus(),
      },
      peerId,
    );
    this.emit();
    this.pump();
  }

  private handleLeave(key: string): void {
    this.peers.delete(key);
    for (const [hash, request] of this.inflight) {
      if (request.peer === key) this.inflight.delete(hash);
    }
    if (this.peers.size === 0) this.aloneSince = Date.now();
    this.emit();
    this.pump();
  }

  private handleMessage(key: string, message: Message): void {
    const peer = this.peers.get(key);
    if (!peer) return;
    switch (message.t) {
      case "sync":
        peer.status = message.status;
        if (message.deck) this.mergeDeck(message.deck);
        this.mergeRoom(message.state);
        break;
      case "state":
        this.mergeRoom(message.state);
        break;
      case "deck":
        this.mergeDeck(message.deck);
        break;
      case "status":
        peer.status = message.status;
        break;
      case "want":
        void this.serve(peer, message.hash);
        return;
      case "lack":
        peer.lacks.set(message.hash, Date.now());
        this.inflight.delete(message.hash);
        break;
    }
    this.emit();
    this.pump();
  }

  private async handleBlob(hash: string, blob: Blob): Promise<void> {
    if (this.held.has(hash)) return;
    if (!(await this.verify(hash, blob))) {
      this.inflight.delete(hash);
      this.pump();
      return;
    }
    await this.store.putBlob(hash, blob);
    this.held.add(hash);
    this.inflight.delete(hash);
    this.blobWaiters.get(hash)?.forEach((notify) => notify());
    this.blobWaiters.delete(hash);
    this.emit();
    this.pump();
  }

  private async serve(peer: LinkedPeer, hash: string): Promise<void> {
    const blob = await this.getBlob(hash);
    if (!blob) {
      peer.link.send({ t: "lack", hash }, peer.peerId);
      return;
    }
    await peer.link.sendBlob(hash, blob, peer.peerId).catch(() => undefined);
  }

  private mergeRoom(incoming: RoomState): void {
    if (!isNewer(incoming.clock, this.room.clock)) return;
    this.room = incoming;
    void this.store.saveRoom(this.roomKey, incoming);
  }

  private mergeDeck(incoming: Deck): void {
    const known = this.decks.get(incoming.id);
    this.persistDeck(known ? mergeDecks(known.deck, incoming) : incoming);
  }

  private updateRoom(patch: Partial<RoomState>): void {
    this.room = {
      ...this.room,
      ...patch,
      clock: this.nextClock(this.room.clock),
    };
    void this.store.saveRoom(this.roomKey, this.room);
    this.broadcast({ t: "state", state: this.room });
    this.emit();
    this.pump();
  }

  private editDeck(deckId: string, edit: (deck: Deck) => Deck): void {
    const current = this.decks.get(deckId)?.deck;
    if (!current) return;
    const deck = { ...edit(current), clock: this.nextClock(current.clock) };
    this.persistDeck(deck);
    this.broadcast({ t: "deck", deck });
    this.emit();
    this.pump();
  }

  private persistDeck(deck: Deck): void {
    const usedAt = Date.now();
    this.decks.set(deck.id, { deck, usedAt });
    void this.store.saveDeck(deck, usedAt);
  }

  private nextClock(current: Clock | null): Clock {
    return { n: (current?.n ?? 0) + 1, by: this.deviceId };
  }

  private currentDeck(): Deck | null {
    const id = this.room.deckId;
    return id ? (this.decks.get(id)?.deck ?? null) : null;
  }

  private itemIds(): string[] {
    return this.currentDeck()?.items.map((item) => item.id) ?? [];
  }

  private recentDecks(): StoredDeck[] {
    return [...this.decks.values()].sort((a, b) => b.usedAt - a.usedAt);
  }

  private missingHashes(): string[] {
    const deck = this.currentDeck();
    if (!deck) return [];
    const live = deck.items.findIndex((item) => item.id === this.room.live);
    const upcoming =
      live === -1
        ? deck.items
        : [...deck.items.slice(live), ...deck.items.slice(0, live)];
    const thumbs = upcoming.flatMap((item) => item.thumb?.hash ?? []);
    const media = upcoming.flatMap(({ media }) =>
      media && (this.role === "display" || media.size <= MAX_REMOTE_MEDIA_BYTES)
        ? media.hash
        : [],
    );
    const urgent = live === -1 ? [] : media.slice(0, 1);
    const ordered =
      this.role === "display"
        ? [...urgent, ...media, ...thumbs]
        : [...thumbs, ...media];
    return [...new Set(ordered)].filter((hash) => !this.held.has(hash));
  }

  private pump(): void {
    const urgent = this.currentDeck()?.items.find(
      (item) => item.id === this.room.live,
    )?.media?.hash;
    for (const hash of this.missingHashes()) {
      if (this.inflight.has(hash)) continue;
      if (this.inflight.size >= MAX_PARALLEL_BLOBS && hash !== urgent) break;
      const source = this.pickSource(hash);
      if (!source) continue;
      const [key, peer] = source;
      this.inflight.set(hash, { peer: key, at: Date.now() });
      peer.link.send({ t: "want", hash }, peer.peerId);
    }
    this.shareStatus();
  }

  private pickSource(hash: string): [string, LinkedPeer] | undefined {
    const now = Date.now();
    return [...this.peers].find(([, peer]) => {
      const lackedAt = peer.lacks.get(hash);
      return lackedAt === undefined || now - lackedAt > LACK_RETRY_MS;
    });
  }

  private touch(hash: string): void {
    const request = this.inflight.get(hash);
    if (request) request.at = Date.now();
  }

  private tick(): void {
    const now = Date.now();
    for (const [hash, request] of this.inflight) {
      if (now - request.at > BLOB_STALL_MS) {
        this.inflight.delete(hash);
        this.peers.get(request.peer)?.lacks.set(hash, now);
      }
    }
    this.pump();
    const isAlone = this.peers.size === 0;
    if (
      isAlone &&
      this.role === "remote" &&
      now - this.aloneSince > this.watchdogMs
    ) {
      this.aloneSince = now;
      this.watchdogMs = Math.min(this.watchdogMs * 2, WATCHDOG_MAX_MS);
      this.probe();
    }
  }

  private broadcast(message: Message): void {
    this.links.forEach((link) => link.send(message));
  }

  private buildStatus(): Status {
    const hashes = this.currentDeck() ? deckHashes(this.currentDeck()!) : [];
    return {
      deviceId: this.deviceId,
      role: this.role,
      ...this.outcome,
      have: hashes.filter((hash) => this.held.has(hash)).length,
      total: hashes.length,
    };
  }

  private shareStatus(): void {
    const status = this.buildStatus();
    const serialized = JSON.stringify(status);
    if (serialized === this.lastStatus) return;
    this.lastStatus = serialized;
    this.broadcast({ t: "status", status });
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  private buildSnapshot(): Snapshot {
    const self = this.buildStatus();
    const { have, total } = self;
    const devices = new Map<string, Status>();
    for (const { status } of this.peers.values()) {
      if (status) devices.set(status.deviceId, status);
    }
    return {
      ready: this.ready,
      room: this.room,
      deck: this.currentDeck(),
      decks: this.recentDecks().map(({ deck }) => ({
        id: deck.id,
        name: deck.name,
        count: deck.items.length,
      })),
      devices: [...devices.values()],
      self,
      linked: this.peers.size > 0,
      have,
      total,
      stored: this.held.size,
    };
  }
}

function emptyRoom(): RoomState {
  return {
    clock: { n: 0, by: "" },
    deckId: null,
    live: null,
    blank: false,
    paused: false,
    played: [],
  };
}

function deckHashes(deck: Deck): string[] {
  return [
    ...new Set(
      deck.items.flatMap((item) => [
        ...(item.media ? [item.media.hash] : []),
        ...(item.thumb ? [item.thumb.hash] : []),
      ]),
    ),
  ];
}

function contentKey(item: Item): string {
  return item.media?.hash ?? item.url ?? `${item.group ?? ""}/${item.label}`;
}
