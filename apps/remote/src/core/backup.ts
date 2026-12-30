import { Zip, ZipPassThrough } from "fflate";

import { createId, hashBlob } from "./ids";
import type { BlobRef, Deck, Item } from "./types";

export const BACKUP_MANIFEST = "spielenium-backup.json";
export const MAX_BACKUP_BYTES = 1.9 * 1024 ** 3;

const VERSION = 1;
const MAX_NAME_LENGTH = 80;
const EXTENSION_BY_SUBTYPE: Record<string, string> = {
  jpeg: "jpg",
  "svg+xml": "svg",
  quicktime: "mov",
};

export type BackupFile = { path: string; blob: Blob };
export type RestoredDeck = {
  name: string;
  items: Item[];
  blobs: Map<string, Blob>;
};

type SavedFile = { path: string; type: string };
type SavedItem = Pick<Item, "kind" | "label" | "group" | "url"> & {
  file?: SavedFile;
  preview?: SavedFile;
};
type Manifest = {
  version: number;
  decks: { name: string; items: SavedItem[] }[];
};

export class BackupTooLargeError extends Error {}

export async function createBackup(
  decks: Deck[],
  getBlob: (hash: string) => Promise<Blob | undefined>,
  onProgress: (done: number, total: number) => void = () => undefined,
): Promise<{ blob: Blob; saved: number; missing: number }> {
  const archive = createArchive();
  const uniquePath = createPathPicker();
  const previews = new Map<string, SavedFile>();
  const manifest: Manifest = { version: VERSION, decks: [] };
  const total = decks.reduce((sum, { items }) => sum + items.length, 0);
  let done = 0;
  let missing = 0;

  const addPreview = async (thumb: BlobRef): Promise<SavedFile | undefined> => {
    const known = previews.get(thumb.hash);
    if (known) return known;
    const blob = await getBlob(thumb.hash);
    if (!blob) return undefined;
    const path = `previews/${thumb.hash}.${extensionFor(thumb.type)}`;
    const preview = { path, type: thumb.type };
    await archive.add(path, blob);
    previews.set(thumb.hash, preview);
    return preview;
  };

  for (const deck of decks) {
    const items: SavedItem[] = [];
    for (const { kind, label, group, url, media, thumb } of deck.items) {
      onProgress(done, total);
      done += 1;
      const blob = media && (await getBlob(media.hash));
      if (media && !blob) {
        missing += 1;
        continue;
      }
      const saved: SavedItem = { kind, label, group, url };
      if (media && blob) {
        const path = uniquePath(
          ["decks", deck.name, ...(group ? [group] : []), label],
          extensionFor(media.type),
        );
        await archive.add(path, blob);
        saved.file = { path, type: media.type };
      }
      if (thumb) saved.preview = await addPreview(thumb);
      items.push(saved);
    }
    manifest.decks.push({ name: deck.name, items });
  }

  await archive.add(
    BACKUP_MANIFEST,
    new Blob([JSON.stringify(manifest, null, 2)]),
  );
  return { blob: archive.finish(), saved: total - missing, missing };
}

export function splitBackups<T extends BackupFile>(
  files: T[],
): { backups: T[][]; rest: T[] } {
  const roots = files
    .filter(({ path }) => isManifest(path))
    .map(({ path }) => path.slice(0, -BACKUP_MANIFEST.length));
  const backups = roots.map((root) =>
    files
      .filter(({ path }) => path.startsWith(root))
      .map((file) => ({ ...file, path: file.path.slice(root.length) })),
  );
  const rest = files.filter(
    ({ path }) => !roots.some((root) => path.startsWith(root)),
  );
  return { backups, rest };
}

export function isManifest(path: string): boolean {
  return path.split("/").pop() === BACKUP_MANIFEST;
}

export async function readBackup(
  files: BackupFile[],
): Promise<{ decks: RestoredDeck[]; failed: number }> {
  const byPath = new Map(
    files.map(({ path, blob }) => [path.normalize(), blob]),
  );
  const manifest = parseManifest(await byPath.get(BACKUP_MANIFEST)!.text());
  let failed = 0;
  const decks: RestoredDeck[] = [];

  for (const { name, items: savedItems } of manifest.decks) {
    const blobs = new Map<string, Blob>();
    const load = async (file?: SavedFile): Promise<BlobRef | undefined> => {
      const blob = file && byPath.get(file.path.normalize());
      if (!blob || !/^(image|video)\//.test(file.type)) return undefined;
      const typed = new Blob([blob], { type: file.type });
      const hash = await hashBlob(typed);
      blobs.set(hash, typed);
      return { hash, type: file.type, size: typed.size };
    };

    const items: Item[] = [];
    for (const { kind, label, group, url, file, preview } of savedItems) {
      const media = await load(file);
      const link = url && /^https?:\/\//.test(url) ? url : undefined;
      if (!label || (kind !== "text" && !media && !link)) {
        failed += 1;
        continue;
      }
      const thumb = await load(preview);
      items.push({
        id: createId(),
        kind,
        label,
        ...(group ? { group } : {}),
        ...(link ? { url: link } : {}),
        ...(media ? { media } : {}),
        ...(thumb ? { thumb } : {}),
      });
    }
    decks.push({ name, items, blobs });
  }
  return { decks, failed };
}

function parseManifest(text: string): Manifest {
  const manifest = JSON.parse(text) as Manifest;
  const isValid =
    manifest.version === VERSION &&
    Array.isArray(manifest.decks) &&
    manifest.decks.every(
      ({ name, items }) =>
        typeof name === "string" &&
        Array.isArray(items) &&
        items.every(
          ({ kind, label }) =>
            ["image", "video", "text"].includes(kind) &&
            typeof label === "string",
        ),
    );
  if (!isValid) throw new Error("Unsupported backup");
  return manifest;
}

function createArchive() {
  const parts: Blob[] = [];
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk as Uint8Array<ArrayBuffer>);
  });
  const flush = () => {
    parts.push(new Blob(chunks));
    chunks = [];
  };

  return {
    async add(path: string, blob: Blob): Promise<void> {
      size += blob.size;
      if (size > MAX_BACKUP_BYTES) throw new BackupTooLargeError();
      const entry = new ZipPassThrough(path);
      zip.add(entry);
      entry.push(new Uint8Array(await blob.arrayBuffer()), true);
      flush();
    },
    finish(): Blob {
      zip.end();
      flush();
      return new Blob(parts, { type: "application/zip" });
    },
  };
}

function createPathPicker() {
  const used = new Set<string>();
  return (segments: string[], extension: string): string => {
    const base = segments.map(safeName).join("/");
    for (let copy = 1; ; copy += 1) {
      const path = `${base}${copy > 1 ? ` (${copy})` : ""}.${extension}`;
      const key = path.normalize().toLowerCase();
      if (used.has(key)) continue;
      used.add(key);
      return path;
    }
  };
}

export function safeName(name: string): string {
  const safe = Array.from(
    name
      .normalize()
      .replace(/[\p{Cc}/\\:*?"<>|]+/gu, " ")
      .replace(/\s+/g, " "),
  )
    .slice(0, MAX_NAME_LENGTH)
    .join("")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return safe || "Untitled";
}

function extensionFor(type: string): string {
  const subtype = type.split("/")[1] ?? "";
  return (
    EXTENSION_BY_SUBTYPE[subtype] ??
    (subtype.replace(/[^a-z0-9]/gi, "") || "bin")
  );
}
