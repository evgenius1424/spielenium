import { useCallback } from "react";
import { toast } from "sonner";

import type { Engine } from "../core/engine";
import { importFiles, parseList } from "../core/import";
import type { Item } from "../core/types";

export function useAddContent(engine: Engine) {
  const addFiles = useCallback(
    async (files: File[]): Promise<Item[]> => {
      if (files.length === 0) return [];
      const target = engine.captureImport();
      const id = toast.loading("Preparing your files…");
      const { added, restored, failed, items } = await importFiles(
        files,
        {
          ...target,
          restore: (decks) => engine.restoreDecks(decks),
        },
        (done, total) => {
          if (total > 0) toast.loading(`Adding ${done} of ${total}…`, { id });
        },
      );
      if (target.cancelled() && !restored) {
        toast.error("Import cancelled. The deck was deleted.", { id });
        return [];
      }
      const skipped = failed > 0 ? ` ${failed} couldn't be read.` : "";
      if (restored > 0)
        toast.success(`Restored ${restored} from the backup.${skipped}`, {
          id,
        });
      else if (added > 0) toast.success(`Added ${added}.${skipped}`, { id });
      else toast.error(`Nothing was added.${skipped}`, { id });
      return items;
    },
    [engine],
  );

  const addWords = useCallback(
    async (text: string) => {
      const words = parseList(text);
      if (words.length === 0) return;
      const accepted = await engine.addItems(words, new Map());
      if (!accepted.length) {
        toast.error("Nothing was added.");
        return;
      }
      toast.success(`Added ${accepted.length}.`);
    },
    [engine],
  );

  return { addFiles, addWords };
}
