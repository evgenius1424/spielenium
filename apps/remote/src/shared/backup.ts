import { toast } from "sonner";

import { BackupTooLargeError, createBackup, safeName } from "../core/backup";
import type { Engine } from "../core/engine";

export type BackupScope = "deck" | "all";

const URL_LIFETIME_MS = 60_000;

export async function saveBackup(
  engine: Engine,
  scope: BackupScope,
): Promise<void> {
  const decks = engine.exportDecks(scope);
  if (decks.length === 0) return;
  const id = toast.loading("Preparing the backup…");
  try {
    const { blob, saved, missing } = await createBackup(
      decks,
      (hash) => engine.getBlob(hash),
      (done, total) => toast.loading(`Saving ${done} of ${total}…`, { id }),
    );
    if (saved === 0 && missing > 0) {
      toast.error("None of the files are on this device yet.", { id });
      return;
    }
    const name = scope === "all" ? "All decks" : safeName(decks[0]!.name);
    const date = new Date().toLocaleDateString("en-CA");
    download(blob, `${name} backup ${date}.zip`);
    if (missing > 0) {
      toast.warning(
        `Saved ${saved}. Left out ${missing} not on this device. Try the device they were added from.`,
        { id, duration: 10_000 },
      );
    } else toast.success(`Backup saved with ${saved}.`, { id });
  } catch (error) {
    toast.error(
      error instanceof BackupTooLargeError
        ? "A backup can hold up to 1.9 GB. Back up one deck at a time."
        : "The backup couldn't be saved.",
      { id },
    );
  }
}

export function pickBackup(onFiles: (files: File[]) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".zip";
  input.hidden = true;
  input.addEventListener("change", () => {
    onFiles([...(input.files ?? [])]);
    input.remove();
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.append(input);
  input.click();
}

function download(blob: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), URL_LIFETIME_MS);
}
