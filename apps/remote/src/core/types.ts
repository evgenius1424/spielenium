export type Role = "display" | "remote";

export type Clock = { n: number; by: string };

export type BlobRef = { hash: string; type: string; size: number };

export type Item = {
  id: string;
  kind: "image" | "video" | "text";
  label: string;
  group?: string;
  media?: BlobRef;
  thumb?: BlobRef;
  url?: string;
  edited?: Clock;
  position?: number;
};

export type Deck = {
  id: string;
  name: string;
  named?: Clock;
  owner?: string;
  clock: Clock;
  items: Item[];
  removed?: string[];
};

export type RoomState = {
  presented?: Clock;
  clock: Clock;
  deckId: string | null;
  live: string | null;
  blank: boolean;
  paused: boolean;
  played: string[];
  marks?: { id: string; clock: Clock; value: boolean }[];
};

export type Status = {
  acknowledged?: Clock;
  sequence?: number;
  deviceId: string;
  role: Role;
  showing: string | null;
  have: number;
  total: number;
  needsTap: boolean;
  failed: string | null;
};

export type Message =
  | { t: "digest"; room: string; deck: string | null; status: Status }
  | { t: "pull"; room: boolean; deck: boolean }
  | { t: "sync"; state: RoomState; deck: Deck | null; status: Status }
  | { t: "state"; state: RoomState }
  | { t: "deck"; deck: Deck }
  | { t: "status"; status: Status }
  | { t: "want"; hash: string }
  | { t: "lack"; hash: string };

export type LinkHandlers = {
  onJoin: (peerId: string) => void;
  onLeave: (peerId: string) => void;
  onMessage: (peerId: string, message: Message) => void;
  onBlob: (peerId: string, hash: string, blob: Blob) => void;
  onProgress: (hash: string, peerId: string) => void;
};

export type Link = {
  start: (handlers: LinkHandlers) => void;
  send: (message: Message, peerId?: string) => void;
  sendBlob: (hash: string, blob: Blob, peerId: string) => Promise<void>;
  probe: () => void;
  close: () => void;
};

export type Store = {
  prepare?: (restore: (exclusive: boolean) => Promise<void>) => Promise<void>;
  close?: () => void;
  loadDecks: () => Promise<DeckRecord[]>;
  saveDeck: (deck: Deck, usedAt: number, presented?: Clock) => Promise<void>;
  deleteDeck: (id: string, deletion: Deletion) => Promise<void>;
  forgetDeck: (id: string) => Promise<void>;
  loadRoom: (key: string) => Promise<RoomState | undefined>;
  saveRoom: (key: string, state: RoomState) => Promise<void>;
  blobKeys: () => Promise<string[]>;
  getBlob: (hash: string) => Promise<Blob | undefined>;
  putBlob: (hash: string, blob: Blob) => Promise<void>;
  deleteBlobs: (hashes: string[]) => Promise<void>;
};

export type StoredDeck = { deck: Deck; usedAt: number; presented?: Clock };
export type Deletion = { deleted: Clock; room: string };
export type DeckRecord = StoredDeck | ({ id: string } & Deletion);
