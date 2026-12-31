import { unzip } from "fflate";

import {
  isManifest,
  readBackup,
  type RestoredDeck,
  splitBackups,
} from "./backup";
import { createId, hashBlob } from "./ids";
import type { BlobRef, Item } from "./types";

export const MAX_EDGE = 3840;
export const MAX_ORIGINAL_EDGE = 6000;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 500 * 1024 * 1024;
export const IMPORT_BATCH = 4;

const THUMB_EDGE = 360;
const VIDEO_THUMB_TIMEOUT_MS = 4_000;
const MIME_BY_EXTENSION: Record<string, string> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  heic: "image/heic",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
  m4v: "video/mp4",
  mov: "video/quicktime",
  mp4: "video/mp4",
  webm: "video/webm",
};
const KEEP_ORIGINAL = new Set(["image/gif", "image/svg+xml"]);

export type Batch = { items: Item[]; blobs: Map<string, Blob> };
export type ImportTarget = {
  cancelled?: () => boolean;
  add: (batch: Batch) => Promise<void | Item[]>;
  restore: (decks: RestoredDeck[]) => Promise<void>;
};
export type ImportResult = {
  added: number;
  restored: number;
  failed: number;
  items: Item[];
};
type Source = { path: string; blob: Blob };

export async function importFiles(
  files: File[],
  target: ImportTarget,
  onProgress: (done: number, total: number) => void,
): Promise<ImportResult> {
  const loose: Source[] = [];
  const sources: Source[] = [];
  const direct: Item[] = [];
  let failed = 0;
  let restored = 0;

  const collect = async (found: Source[]) => {
    const { backups, rest } = splitBackups(found);
    sources.push(...rest);
    for (const backup of backups) {
      try {
        const { decks, failed: broken } = await readBackup(backup);
        await target.restore(decks);
        restored += decks.reduce((sum, { items }) => sum + items.length, 0);
        failed += broken;
      } catch {
        failed += 1;
      }
    }
  };

  for (const file of files) {
    try {
      const extension = extensionOf(file.name);
      const path = file.webkitRelativePath || file.name;
      if (extension === "zip") await collect(await readZip(file));
      else if (isManifest(path)) loose.push({ path, blob: file });
      else if (extension === "json")
        direct.push(...parseJson(await file.text()));
      else if (extension === "txt" || extension === "csv")
        direct.push(...parseList(await file.text()));
      else loose.push({ path, blob: file });
    } catch {
      failed += 1;
    }
  }

  await collect(loose);
  const items: Item[] = [];
  const commit = async (batch: Batch) => {
    const accepted = (await target.add(batch)) ?? batch.items;
    items.push(...accepted);
    failed += batch.items.length - accepted.length;
  };
  if (direct.length) await commit({ items: direct, blobs: new Map() });

  const ordered = stripSharedRoot(sources).sort((a, b) =>
    compareLabels(a.path, b.path),
  );

  for (let index = 0; index < ordered.length; index += IMPORT_BATCH) {
    if (target.cancelled?.()) break;
    onProgress(index, ordered.length);
    const batch: Batch = { items: [], blobs: new Map() };
    const results = await Promise.allSettled(
      ordered
        .slice(index, index + IMPORT_BATCH)
        .map((source) => toItem(source, batch.blobs)),
    );
    for (const result of results) {
      if (result.status === "fulfilled") batch.items.push(result.value);
      else failed += 1;
    }
    if (batch.items.length) await commit(batch);
  }
  onProgress(ordered.length, ordered.length);
  if (target.cancelled?.()) return { added: 0, restored, failed, items: [] };
  return { added: items.length, restored, failed, items };
}

export function parseList(text: string): Item[] {
  let group: string | undefined;
  const items: Item[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      group = line.replace(/^#+\s*/, "") || undefined;
      continue;
    }
    items.push(textItem(line, group));
  }
  return items;
}

export function parseJson(text: string): Item[] {
  const data: unknown = JSON.parse(text);
  const list = Array.isArray(data)
    ? data
    : (data as { items?: unknown[] }).items;
  if (!Array.isArray(list)) throw new Error("No items in file");
  return list.flatMap((entry) => {
    if (typeof entry === "string") return [textItem(entry)];
    const { name, url, group, text: body } = entry as Record<string, string>;
    if (url && /^https?:\/\//.test(url)) {
      const type = MIME_BY_EXTENSION[extensionOf(url.split(/[?#]/)[0]!)] ?? "";
      return [
        {
          id: createId(),
          kind: type.startsWith("video/") ? "video" : "image",
          label: name || labelFromPath(url),
          group,
          url,
        } satisfies Item,
      ];
    }
    const label = body || name;
    return label ? [textItem(label, group)] : [];
  });
}

export function labelFromPath(path: string): string {
  const file = path.split("/").pop() ?? path;
  const base = file.replace(/\.[^.]+$/, "");
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || file;
}

export function groupFromPath(path: string): string | undefined {
  const folder = path.split("/").slice(0, -1).pop();
  return folder ? labelFromPath(folder) : undefined;
}

export function stripSharedRoot<T extends { path: string }>(sources: T[]): T[] {
  const root = sources[0]?.path.split("/")[0];
  const shared =
    root !== undefined &&
    sources.every((source) => source.path.startsWith(`${root}/`));
  if (!shared) return sources;
  return sources.map((source) => ({
    ...source,
    path: source.path.slice(root.length + 1),
  }));
}

export function compareLabels(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

async function toItem(
  { path, blob }: Source,
  blobs: Map<string, Blob>,
): Promise<Item> {
  const type = blob.type || (MIME_BY_EXTENSION[extensionOf(path)] ?? "");
  if (blob.size > MAX_MEDIA_BYTES) throw new Error("File too large");
  const typed = blob.type === type ? blob : new Blob([blob], { type });
  const base = {
    id: createId(),
    label: labelFromPath(path),
    group: groupFromPath(path),
  };

  if (type.startsWith("video/")) {
    const poster = await videoFrame(typed).catch(() => null);
    return {
      ...base,
      kind: "video",
      media: await keep(typed, blobs),
      ...(poster ? { thumb: await keep(poster, blobs) } : {}),
    };
  }
  if (!type.startsWith("image/")) throw new Error("Unsupported file");
  if (type === "image/svg+xml") {
    return { ...base, kind: "image", media: await keep(typed, blobs) };
  }

  const bitmap = await createImageBitmap(typed);
  try {
    const edge = Math.max(bitmap.width, bitmap.height);
    const isHeavy = edge > MAX_ORIGINAL_EDGE || typed.size > MAX_IMAGE_BYTES;
    const hasAlpha = type !== "image/jpeg";
    const isUniversal = ["image/jpeg", "image/png", "image/webp"].includes(
      type,
    );
    const full =
      KEEP_ORIGINAL.has(type) || (isUniversal && !isHeavy)
        ? typed
        : await render(bitmap, MAX_EDGE, 0.9, hasAlpha);
    const thumb = await render(bitmap, THUMB_EDGE, 0.75, hasAlpha);
    return {
      ...base,
      kind: "image",
      media: await keep(full, blobs),
      thumb: await keep(thumb, blobs),
    };
  } finally {
    bitmap.close();
  }
}

async function keep(blob: Blob, blobs: Map<string, Blob>): Promise<BlobRef> {
  const hash = await hashBlob(blob);
  blobs.set(hash, blob);
  return { hash, type: blob.type, size: blob.size };
}

async function render(
  source: ImageBitmap | HTMLVideoElement,
  maxEdge: number,
  quality: number,
  hasAlpha = false,
): Promise<Blob> {
  const width =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const height =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return encode(canvas, hasAlpha ? "image/webp" : "image/jpeg", quality);
}

function encode(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Encoding failed"))),
      type,
      quality,
    ),
  );
}

async function videoFrame(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await waitFor(video, "loadeddata");
    video.currentTime = Math.min(1, video.duration / 4 || 0);
    await waitFor(video, "seeked");
    return await render(video, THUMB_EDGE, 0.75);
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

function waitFor(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Video timed out")),
      VIDEO_THUMB_TIMEOUT_MS,
    );
    video.addEventListener(
      event,
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function readZip(file: File): Promise<Source[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>(
    (resolve, reject) =>
      unzip(
        bytes,
        {
          filter: ({ name, originalSize }) =>
            !name.endsWith("/") && originalSize <= MAX_MEDIA_BYTES,
        },
        (error, result) => (error ? reject(error) : resolve(result)),
      ),
  );
  const paths = Object.keys(entries);
  const isBackup = paths.some(isManifest);
  return paths
    .filter((path) => isBackup || isMediaPath(path))
    .map((path) => ({
      path,
      blob: new Blob([entries[path] as Uint8Array<ArrayBuffer>], {
        type: MIME_BY_EXTENSION[extensionOf(path)],
      }),
    }));
}

function isMediaPath(path: string): boolean {
  const file = path.split("/").pop() ?? "";
  return (
    !path.startsWith("__MACOSX/") &&
    !file.startsWith(".") &&
    extensionOf(file) in MIME_BY_EXTENSION
  );
}

function extensionOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

function textItem(label: string, group?: string): Item {
  return { id: createId(), kind: "text", label, ...(group ? { group } : {}) };
}
