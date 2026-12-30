import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";

import {
  isUnnamed,
  type Pasted,
  readClipboard,
  readPaste,
} from "../core/clipboard";
import type { Engine } from "../core/engine";
import type { Item } from "../core/types";
import { useBlobUrl } from "../lib/use-blob-url";
import { Sheet } from "./sheet";
import { useAddContent } from "./use-add-content";

export function usePaste(
  engine: Engine,
  isEnabled: boolean,
  onPasted: () => void,
) {
  const { addFiles, addWords } = useAddContent(engine);
  const [naming, setNaming] = useState<Item | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const saveName = () => {
    const name = input.current?.value.trim();
    if (naming && name) engine.renameItem(naming.id, name);
  };

  const add = async ({ files, text }: Pasted) => {
    if (files.length === 0 && !text.trim()) {
      toast.error("There is no picture or text to paste.");
      return;
    }
    saveName();
    setNaming(null);
    onPasted();
    if (files.length === 0) return addWords(text);

    const count = engine.getSnapshot().deck?.items.length ?? 0;
    const items = await addFiles(
      files.map((file, index) =>
        isUnnamed(file)
          ? new File([file], `Picture ${count + index + 1}`, {
              type: file.type,
            })
          : file,
      ),
    );
    const hash = items[0]?.media?.hash;
    if (files.length !== 1 || !isUnnamed(files[0]!) || !hash) return;
    const added = engine
      .getSnapshot()
      .deck?.items.find((item) => item.media?.hash === hash);
    setNaming(added ?? null);
  };

  const paste = async () => {
    try {
      await add(await readClipboard());
    } catch {
      toast.error("The browser didn't allow pasting. Try the paste shortcut.");
    }
  };

  const receive = useEffectEvent((event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    const pasted = readPaste(event.clipboardData);
    if (pasted.files.length === 0 && isTyping(event.target)) return;
    event.preventDefault();
    void add(pasted);
  });

  useEffect(() => {
    if (!isEnabled) return;
    const listener = (event: ClipboardEvent) => receive(event);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, [isEnabled]);

  const nameSheet = (
    <Sheet
      open={naming !== null}
      onOpenChange={(open) => !open && setNaming(null)}
      title="Name this picture"
      description="You find it by this name when you search."
    >
      {naming && (
        <form
          key={naming.id}
          onSubmit={(event) => {
            event.preventDefault();
            saveName();
            setNaming(null);
          }}
        >
          <Preview engine={engine} item={naming} />
          <Input
            ref={input}
            autoFocus
            aria-label="Picture name"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={naming.label}
            className="h-14 rounded-2xl px-4 text-lg md:text-lg"
          />
          <Button
            type="submit"
            className="mt-3 h-14 w-full rounded-2xl text-lg"
          >
            Save
          </Button>
        </form>
      )}
    </Sheet>
  );

  return { paste: () => void paste(), nameSheet };
}

function Preview({ engine, item }: { engine: Engine; item: Item }) {
  const url = useBlobUrl(engine, item.media?.hash);
  return url ? (
    <img
      src={url}
      alt=""
      className="mb-4 max-h-[36dvh] w-full rounded-2xl bg-black object-contain"
    />
  ) : null;
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest("input, textarea") !== null
  );
}
