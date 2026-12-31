import { digest } from "./digest";
import { isNewer } from "./clock";
import { canonicalDeck, mergeDecks, mergeRooms } from "./deck";
import { valid } from "./wire";
import type { RestoredDeck } from "./backup";
import { createId, hashBlob } from "./ids";
import type {
  Clock,
  Deck,
  Deletion,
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
  writer?: string;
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
  private readonly generations = new Map<string, number>();
  private readonly deleted = new Map<string, Deletion>();
  private readonly held = new Set<string>();
  private readonly inflight = new Map<string, { peer: string; at: number }>();
  private readonly blobWaiters = new Map<string, Set<() => void>>();

  private room: RoomState = emptyRoom();
  private stopped = false;
  private starting = false;
  private readonly cancelled = new Set<() => void>();
  private readonly writer: string;

  private readonly pending = new Set<string>();
  private readonly queued: (() => void)[] = [];
  private ready = false;
  private outcome: Pick<Status, "showing" | "needsTap" | "failed"> = {
    showing: null,
    needsTap: false,
    failed: null,
  };
  private snapshot: Snapshot = this.buildSnapshot();
  private ticker?: ReturnType<typeof setInterval>;
  private sequence = 0;
  private lastStatus = "";
  private lastProbe = Date.now();
  private watchdogMs = WATCHDOG_MIN_MS;

  constructor(options: EngineOptions) {
    this.code = options.code;
    this.role = options.role;
    this.store = options.store;
    this.links = options.links;
    this.deviceId = options.deviceId ?? createId();
    this.writer = options.writer ?? crypto.randomUUID();
    this.verify =
      options.verify ?? (async (hash, blob) => (await hashBlob(blob)) === hash);
  }

  async start(): Promise<void> {
    if (this.stopped || this.starting) return;
    this.starting = true;
    if (this.store.prepare)
      await this.store.prepare((exclusive) => this.restore(exclusive));
    else await this.restore(false);
    if (this.stopped) return;
    this.ready = true;
    this.queued.splice(0).forEach((f) => f());
    if (this.stopped) return;
    this.emit();
    this.links.forEach((link, index) => {
      if (this.stopped) return;
      link.start({
        onJoin: (id) => this.handleJoin(`${index}/${id}`, link, id),
        onLeave: (id) => this.handleLeave(`${index}/${id}`),
        onMessage: (id, message) =>
          this.handleMessage(`${index}/${id}`, message),
        onBlob: (id, hash, blob) =>
          void this.handleBlob(`${index}/${id}`, hash, blob),
        onProgress: (hash, id) => {
          if (this.inflight.get(hash)?.peer === `${index}/${id}`)
            this.touch(hash);
        },
      });
    });
    if (!this.stopped) this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    this.stopped = true;
    this.store.close?.();
    this.queued.length = 0;
    this.cancelled.forEach((f) => f());
    this.cancelled.clear();
    this.blobWaiters.clear();
    this.listeners.clear();
    clearInterval(this.ticker);
    this.links.forEach((link) => link.close());
    this.peers.clear();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  probe = (): void => {
    if (!this.stopped) this.links.forEach((link) => link.probe());
  };

  show(itemId: string): void {
    if (this.defer(() => this.show(itemId)) || !this.itemIds().includes(itemId))
      return;

    this.updateRoom({
      live: itemId,
      blank: false,
      paused: false,
      played: this.room.played.includes(itemId)
        ? this.room.played
        : [...this.room.played, itemId],
    });
  }

  step(direction: 1 | -1, order?: string[]): void {
    if (this.defer(() => this.step(direction, order))) return;
    order ??= this.itemIds();
    if (order.length === 0) return;
    const index = this.room.live ? order.indexOf(this.room.live) : -1;
    const start = index === -1 && direction === -1 ? 0 : index;
    const next = order[(start + direction + order.length) % order.length];
    if (next) this.show(next);
  }

  random(pool?: string[]): void {
    if (this.defer(() => this.random(pool))) return;
    pool ??= this.itemIds();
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
    if (this.defer(() => this.togglePlayed(itemId))) return;

    const played = this.room.played.includes(itemId)
      ? this.room.played.filter((id) => id !== itemId)
      : [...this.room.played, itemId];
    this.updateRoom({ played });
  }

  resetPlayed(): void {
    if (this.defer(() => this.resetPlayed())) return;

    const ids = new Set(this.itemIds());
    this.updateRoom({
      played: this.room.played.filter((id) => !ids.has(id)),
    });
  }

  present(deckId: string): void {
    if (this.defer(() => this.present(deckId))) return;

    const stored = this.decks.get(deckId);
    if (!stored) return;
    this.updateRoom({
      deckId,
      presented: this.nextClock(this.room.clock),
      live: null,
      blank: false,
      paused: false,
    });
    this.persistDeck(stored.deck);
    this.broadcast({ t: "deck", deck: stored.deck });
  }

  createDeck(name: string, id = createId()): string {
    if (this.defer(() => this.createDeck(name, id))) return id;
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

  importTarget(): string {
    if (!this.stopped && this.room.deckId && !this.currentDeck())
      this.persistDeck({
        id: this.room.deckId,
        name: "My deck",
        items: [],
        clock: { n: 0, by: "" },
      });
    return this.room.deckId ?? this.createDeck("My deck", this.firstDeckId());
  }

  captureImport() {
    let target = this.room.deckId;
    let generation = target ? this.generations.get(target) : undefined;
    const cancelled = () =>
      this.stopped || (!!target && generation !== this.generations.get(target));
    return {
      cancelled,
      add: async ({
        items,
        blobs,
      }: {
        items: Item[];
        blobs: Map<string, Blob>;
      }) => {
        if (cancelled()) return [];
        if (!target) {
          target = this.importTarget();
          generation = this.generations.get(target);
        }
        return this.addItems(items, blobs, target);
      },
    };
  }

  async addItems(
    items: Item[],
    blobs: Map<string, Blob>,
    deckId?: string,
  ): Promise<Item[]> {
    if (this.stopped) return [];
    if (!this.ready)
      return new Promise((resolve) => {
        const cancel = () => resolve([]);
        this.cancelled.add(cancel);
        this.queued.push(() => {
          this.cancelled.delete(cancel);
          resolve(this.addItems(items, blobs, deckId));
        });
      });
    const target = deckId ?? this.importTarget();
    const generation = this.generations.get(target);
    if (!this.decks.has(target)) return [];
    await Promise.all(
      [...blobs].map(async ([hash, blob]) => {
        if (
          !(await this.verify(hash, blob)) ||
          this.stopped ||
          !this.decks.has(target)
        )
          return;
        await this.saveBytes(hash, blob);
      }),
    );
    if (this.stopped) return [];
    if (this.generations.get(target) !== generation) return [];
    let accepted: Item[] = [];
    this.editDeck(target, (deck) => {
      const known = new Set(deck.items.map(contentKey));
      const ids = new Set([
        ...(deck.removed ?? []),
        ...deck.items.map((i) => i.id),
      ]);
      let position = deck.items.reduce(
        (n, i) => Math.max(n, i.position ?? 0),
        0,
      );
      const fresh = items
        .filter((i) => {
          if (known.has(contentKey(i)) || ids.has(i.id)) return false;
          known.add(contentKey(i));
          ids.add(i.id);
          return true;
        })
        .map((i) => ({ ...i, position: ++position }));
      accepted = fresh;
      return { ...deck, items: [...deck.items, ...fresh] };
    });
    return accepted;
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
      if (this.stopped) return;
      await Promise.all(
        [...blobs].map(async ([hash, blob]) => {
          if (!(await this.verify(hash, blob)))
            throw Error("Invalid backup file");
          if (!this.stopped) await this.saveBytes(hash, blob);
        }),
      );
      if (this.stopped) return;
      const isTaken = [...this.decks.values()].some(
        ({ deck }) => deck.name === name,
      );
      const deck: Deck = {
        id: createId(),
        name: isTaken ? `${name} (restored)` : name,
        owner: this.browserId,
        clock: this.nextClock(null),
        items: items.map((item, index) => ({ ...item, position: index + 1 })),
      };
      this.persistDeck(deck);
      ids.push(deck.id);
    }
    if (ids[0]) this.present(ids[0]);
  }

  removeItems(itemIds: string[]): Removal | null {
    if (this.defer(() => this.removeItems(itemIds))) return null;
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
    if (this.defer(() => this.undoRemoval({ deckId, entries }))) return;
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
    if (this.defer(() => this.renameItem(itemId, label))) return;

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
    if (this.defer(() => this.renameDeck(deckId, name))) return;

    if (name.trim()) {
      this.editDeck(deckId, (deck) => ({
        ...deck,
        name: name.trim(),
        named: this.nextClock(deck.clock),
      }));
    }
  }

  async deleteDeck(deckId: string): Promise<void> {
    if (this.defer(() => void this.deleteDeck(deckId))) return;
    const previous = this.decks.get(deckId);
    if (!previous) return;
    this.generations.set(deckId, (this.generations.get(deckId) ?? 0) + 1);
    const removed = { deleted: this.room.clock, room: this.code };
    this.deleted.set(deckId, removed);
    this.decks.delete(deckId);
    try {
      await this.store.deleteDeck(deckId, removed);
    } catch {
      if (!this.stopped && this.deleted.get(deckId) === removed) {
        this.deleted.delete(deckId);
        this.decks.set(deckId, previous);
        this.emit();
      }
      return;
    }
    if (this.stopped || this.deleted.get(deckId) !== removed) return;

    if (this.room.deckId === deckId) {
      this.updateRoom({ deckId: null, live: null, blank: false });
    }

    this.emit();
  }

  report(
    patch: Partial<Pick<Status, "showing" | "needsTap" | "failed">>,
  ): void {
    if (this.stopped) return;
    if (patch.failed && patch.failed !== this.room.live) return;
    this.outcome = { ...this.outcome, ...patch };
    if (patch.failed) this.outcome.showing = null;
    this.shareStatus();
    this.emit();
  }

  async getBlob(hash: string): Promise<Blob | undefined> {
    if (this.stopped) return;
    const blob = await this.store.getBlob(hash);
    if (this.stopped) return;
    if (!blob && this.held.delete(hash)) {
      this.emit();
      this.pump();
    }
    return blob;
  }

  onBlob(hash: string, callback: () => void): () => void {
    const waiters = this.blobWaiters.get(hash) ?? new Set();
    waiters.add(callback);
    this.blobWaiters.set(hash, waiters);
    return () => waiters.delete(callback);
  }

  private defer(action: () => void) {
    if (this.stopped) return true;
    if (this.ready) return false;
    this.queued.push(action);
    return true;
  }

  private async saveBytes(hash: string, blob: Blob) {
    await this.store.putBlob(hash, blob);
    if (this.stopped) return;
    this.held.add(hash);
    this.blobWaiters.get(hash)?.forEach((f) => f());
    this.blobWaiters.delete(hash);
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

  private async restore(exclusive: boolean): Promise<void> {
    if (this.stopped) return;
    const keys = await this.store.blobKeys();
    if (this.stopped) return;
    const [stored, own, sibling] = await Promise.all([
      this.store.loadDecks(),
      this.store.loadRoom(this.roomKey),
      this.store.loadRoom(this.siblingRoomKey),
    ]);
    if (this.stopped) return;
    const room = own && sibling ? mergeRooms(own, sibling) : (own ?? sibling);
    keys.forEach((key) => this.held.add(key));
    for (const entry of stored) {
      if ("deleted" in entry) this.deleted.set(entry.id, entry);
      else
        this.decks.set(entry.deck.id, {
          ...entry,
          deck: canonicalDeck(entry.deck),
        });
    }
    if (room) this.room = room;
    this.checkPresentation();
    if (exclusive && this.role === "display") await this.dropStaleDecks();
    if (!this.stopped && exclusive) await this.collectGarbage();
    if (this.stopped) return;
    if (this.room.deckId && !this.currentDeck()) this.importTarget();
    const recent = this.recentDecks()[0];
    if (!room && this.role === "remote" && recent) {
      this.room = {
        ...emptyRoom(),
        clock: { n: 0, by: this.writer },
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
      if (this.stopped) return;
      this.decks.delete(deck.id);
      await this.store.forgetDeck(deck.id);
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
    if (this.stopped) return;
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
    if (this.stopped) return;
    this.peers.delete(key);
    for (const [hash, request] of this.inflight) {
      if (request.peer === key) this.inflight.delete(hash);
    }
    if (this.peers.size === 0) this.lastProbe = Date.now();
    this.emit();
    this.pump();
  }

  private handleMessage(key: string, message: Message): void {
    const peer = this.peers.get(key);
    if (!peer || !valid(message)) return;
    if (
      (message.t === "state" || message.t === "sync") &&
      message.state.clock.n > this.room.clock.n + 1000000
    )
      return;
    if (
      (message.t === "deck" || message.t === "sync") &&
      message.deck &&
      message.deck.clock.n >
        (this.decks.get(message.deck.id)?.deck.clock.n ?? 0) + 1000000
    )
      return;
    switch (message.t) {
      case "digest": {
        const current = this.currentDeck();
        const room = message.room !== digest(this.room);
        const deck =
          message.deck !== null &&
          (!current || message.deck !== digest(current));
        if (room || deck)
          peer.link.send({ t: "pull", room, deck }, peer.peerId);
        if (!this.acceptStatus(peer, message.status)) return;
        this.emit();
        return;
      }
      case "pull": {
        if (message.room)
          peer.link.send({ t: "state", state: this.room }, peer.peerId);
        const deck = this.currentDeck();
        if (message.deck && deck)
          peer.link.send({ t: "deck", deck }, peer.peerId);
        return;
      }
      case "sync": {
        const status = this.acceptStatus(peer, message.status);
        const room = this.mergeRoom(message.state);
        const deck = message.deck && this.mergeDeck(message.deck);
        if (!status && !room && !deck) return;
        break;
      }
      case "state":
        if (!this.mergeRoom(message.state)) return;
        break;
      case "deck":
        if (!this.mergeDeck(message.deck)) return;
        break;
      case "status":
        if (this.acceptStatus(peer, message.status)) this.emit();
        return;
      case "want":
        void this.serve(peer, message.hash);
        return;
      case "lack":
        peer.lacks.set(message.hash, Date.now());
        if (this.inflight.get(message.hash)?.peer === key)
          this.inflight.delete(message.hash);
        break;
    }
    this.emit();
    this.pump();
  }

  private async handleBlob(key: string, hash: string, blob: Blob) {
    const peer = this.peers.get(key);
    if (
      !peer ||
      this.inflight.get(hash)?.peer !== key ||
      this.pending.has(hash)
    )
      return;
    this.pending.add(hash);
    try {
      if (!(await this.verify(hash, blob))) throw Error("hash");
      if (this.stopped) return;
      await this.saveBytes(hash, blob);
    } catch {
      peer.lacks.set(hash, Date.now());
    } finally {
      this.pending.delete(hash);
    }
    if (this.stopped) return;
    if (this.held.has(hash) || this.inflight.get(hash)?.peer === key)
      this.inflight.delete(hash);
    this.emit();
    this.pump();
  }

  private async serve(peer: LinkedPeer, hash: string): Promise<void> {
    const blob = await this.getBlob(hash);
    if (this.stopped || ![...this.peers.values()].includes(peer)) return;
    if (!blob) {
      peer.link.send({ t: "lack", hash }, peer.peerId);
      return;
    }
    await peer.link.sendBlob(hash, blob, peer.peerId).catch(() => undefined);
  }

  private acceptStatus(peer: LinkedPeer, status: Status) {
    if (
      peer.status &&
      ((status.sequence ?? 0) < (peer.status.sequence ?? 0) ||
        digest(peer.status) === digest(status))
    )
      return false;
    peer.status = status;
    return true;
  }

  private checkPresentation(isFromPeer = false) {
    const { deckId, presented } = this.room;
    if (!deckId) return;
    const deletion = this.deleted.get(deckId);
    if (!deletion) return;
    const isElsewhere = isFromPeer && deletion.room !== this.code;
    if (isElsewhere || (presented && isNewer(presented, deletion.deleted))) {
      this.deleted.delete(deckId);
      void this.store.forgetDeck(deckId);
      return;
    }
    this.room = {
      ...this.room,
      clock: this.nextClock(this.room.clock),
      deckId: null,
      live: null,
      blank: false,
    };
  }

  private mergeRoom(incoming: RoomState) {
    const merged = mergeRooms(this.room, incoming);
    if (digest(merged) === digest(this.room)) return false;
    this.room = merged;
    this.checkPresentation(true);
    if (this.room.deckId && !this.currentDeck()) this.importTarget();
    void this.store.saveRoom(this.roomKey, this.room);
    this.broadcast({ t: "state", state: this.room });
    return true;
  }

  private mergeDeck(incoming: Deck) {
    if (this.deleted.has(incoming.id)) return false;
    const known = this.decks.get(incoming.id)?.deck;
    if (known && incoming.clock.n === 0) return;
    const deck =
      known && known.clock.n !== 0 ? mergeDecks(known, incoming) : incoming;
    if (known && digest(deck) === digest(known)) return false;
    this.persistDeck(deck);
    this.broadcast({ t: "deck", deck });
    return true;
  }

  private updateRoom(patch: Partial<RoomState>) {
    if (this.defer(() => this.updateRoom(patch))) return;
    const clock = this.nextClock(this.room.clock);
    const next = { ...this.room, ...patch, clock };
    const old = new Set(this.room.played),
      played = new Set(next.played);
    const marks = [...new Set([...old, ...played])]
      .filter((id) => old.has(id) !== played.has(id))
      .map((id) => ({ id, value: played.has(id), clock }));
    this.room = mergeRooms(this.room, { ...next, marks });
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
    deck = canonicalDeck(deck);
    const usedAt = Date.now();
    this.decks.set(deck.id, { deck, usedAt });
    void this.store.saveDeck(
      deck,
      usedAt,
      deck.id === this.room.deckId ? this.room.presented : undefined,
    );
  }

  private nextClock(current: Clock | null): Clock {
    return { n: (current?.n ?? 0) + 1, by: this.writer };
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
    if (this.stopped) return;
    const missing = this.missingHashes();
    for (const hash of this.inflight.keys())
      if (!missing.includes(hash)) this.inflight.delete(hash);
    if (
      urgent &&
      missing.includes(urgent) &&
      !this.inflight.has(urgent) &&
      this.pickSource(urgent) &&
      this.inflight.size >= MAX_PARALLEL_BLOBS
    )
      this.inflight.delete([...this.inflight.keys()].pop()!);
    for (const hash of urgent && missing.includes(urgent)
      ? [urgent, ...missing]
      : missing) {
      if (this.inflight.has(hash)) continue;
      if (this.inflight.size >= MAX_PARALLEL_BLOBS) break;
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
    return [...this.peers]
      .sort(
        ([, a], [, b]) => (a.lacks.get(hash) ?? -1) - (b.lacks.get(hash) ?? -1),
      )
      .find(([, peer]) => {
        const lackedAt = peer.lacks.get(hash);
        return lackedAt === undefined || now - lackedAt > LACK_RETRY_MS;
      });
  }

  private touch(hash: string): void {
    const request = this.inflight.get(hash);
    if (request) request.at = Date.now();
  }

  private tick(): void {
    if (this.stopped) return;
    const now = Date.now();
    for (const [hash, request] of this.inflight) {
      if (now - request.at > BLOB_STALL_MS) {
        this.inflight.delete(hash);
        this.peers.get(request.peer)?.lacks.set(hash, now);
      }
    }
    this.pump();
    if (this.peers.size) {
      const deck = this.currentDeck();
      this.broadcast({
        t: "digest",
        room: digest(this.room),
        deck: deck ? digest(deck) : null,
        status: this.buildStatus(),
      });
    }
    if (now - this.lastProbe > this.watchdogMs) {
      this.lastProbe = now;
      this.watchdogMs = Math.min(this.watchdogMs * 2, WATCHDOG_MAX_MS);
      this.probe();
    }
  }

  private broadcast(message: Message): void {
    if (!this.stopped) this.links.forEach((link) => link.send(message));
  }

  private buildStatus(): Status {
    const hashes = this.currentDeck() ? deckHashes(this.currentDeck()!) : [];
    return {
      deviceId: this.deviceId + ":" + this.writer,
      acknowledged: this.room.clock,
      sequence: this.sequence,
      role: this.role,
      ...this.outcome,
      showing:
        this.room.blank || this.room.live !== this.outcome.showing
          ? null
          : this.outcome.showing,
      have: hashes.filter((hash) => this.held.has(hash)).length,
      total: hashes.length,
    };
  }

  private shareStatus(): void {
    const status = this.buildStatus();
    const serialized = JSON.stringify({ ...status, sequence: 0 });
    if (serialized === this.lastStatus) return;
    this.lastStatus = serialized;
    this.broadcast({
      t: "status",
      status: { ...status, sequence: ++this.sequence },
    });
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
      if (
        !status ||
        (devices.get(status.deviceId)?.sequence ?? -1) > (status.sequence ?? 0)
      )
        continue;
      const ack = status.acknowledged;
      devices.set(
        status.deviceId,
        ack?.n === this.room.clock.n &&
          ack.by === this.room.clock.by &&
          !this.room.blank
          ? status
          : { ...status, showing: null },
      );
    }
    return {
      ready: this.ready,
      room:
        this.room.live && !this.itemIds().includes(this.room.live)
          ? { ...this.room, live: null }
          : this.room,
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
