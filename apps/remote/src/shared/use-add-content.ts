import { useCallback } from "react";
import { toast } from "sonner";

import type { Engine } from "../core/engine";
import { importFiles, parseList } from "../core/import";
import type { Item } from "../core/types";

export function useAddContent(engine: Engine) {
  const addFiles = useCallback(
    async (files: File[]): Promise<Item[]> => {
      if (files.length === 0) return [];
      const id = toast.loading("Preparing your files…");
      const { added, failed, items } = await importFiles(
        files,
        (batch) => engine.addItems(batch.items, batch.blobs),
        (done, total) => {
          if (total > 0) toast.loading(`Adding ${done} of ${total}…`, { id });
        },
      );
      const skipped = failed > 0 ? ` ${failed} couldn't be read.` : "";
      if (added > 0) toast.success(`Added ${added}.${skipped}`, { id });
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
