import { useCallback } from "react";
import { toast } from "sonner";

import type { Engine } from "../core/engine";
import { importFiles, parseList } from "../core/import";
import type { Item } from "../core/types";

export function useAddContent(engine: Engine) {
  const addFiles = useCallback(
    async (files: File[]): Promise<Item[]> => {
      if (files.length === 0) return [];
      let target = engine.getSnapshot().room.deckId;
      const id = toast.loading("Preparing your files…");
      const { added, restored, failed, items } = await importFiles(
        files,
        {
          add: (batch) =>
            engine.addItems(
              batch.items,
              batch.blobs,
              (target ??= engine.importTarget()),
            ),
          restore: (decks) => engine.restoreDecks(decks),
        },
        (done, total) => {
          if (total > 0) toast.loading(`Adding ${done} of ${total}…`, { id });
        },
      );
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
      await engine.addItems(words, new Map());
      toast.success(`Added ${words.length}.`);
    },
    [engine],
  );

  return { addFiles, addWords };
}
