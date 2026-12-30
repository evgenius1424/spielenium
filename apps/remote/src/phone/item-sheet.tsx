import { Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@repo/ui/components/button";

import type { Engine } from "../core/engine";
import type { Item } from "../core/types";
import { useBlobUrl } from "../lib/use-blob-url";
import { Sheet } from "../shared/sheet";

export function ItemSheet({
  engine,
  item,
  isPlayed,
  onShow,
  onClose,
}: {
  engine: Engine;
  item: Item | null;
  isPlayed: boolean;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<Item | null>(item);
  if (item && item !== shown) setShown(item);

  return (
    <Sheet
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      title={shown?.label ?? ""}
      description="Only you can see this."
    >
      {shown && (
        <Body
          key={shown.id}
          engine={engine}
          item={shown}
          isPlayed={isPlayed}
          onShow={onShow}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

function Body({
  engine,
  item,
  isPlayed,
  onShow,
  onClose,
}: {
  engine: Engine;
  item: Item;
  isPlayed: boolean;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const url = useBlobUrl(engine, item.media?.hash) ?? item.url;

  const act = (action: () => void) => () => {
    action();
    onClose();
  };

  const rename = () => {
    const label = window.prompt("Name on your phone", item.label);
    if (label) engine.renameItem(item.id, label);
  };

  return (
    <>
      {url && item.kind === "image" && (
        <img
          src={url}
          alt=""
          className="mb-4 max-h-[46dvh] w-full rounded-2xl bg-black object-contain"
        />
      )}
      {url && item.kind === "video" && (
        <video
          src={url}
          controls
          playsInline
          className="mb-4 max-h-[46dvh] w-full rounded-2xl bg-black"
        />
      )}
      <Button
        className="h-14 w-full rounded-2xl text-lg"
        onClick={act(() => onShow(item.id))}
      >
        Show on screen
      </Button>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Secondary onClick={rename}>
          <Pencil /> Rename
        </Secondary>
        <Secondary onClick={act(() => engine.togglePlayed(item.id))}>
          <RotateCcw /> {isPlayed ? "Not shown" : "Skip"}
        </Secondary>
        <Secondary onClick={act(() => engine.removeItem(item.id))}>
          <Trash2 /> Remove
        </Secondary>
      </div>
    </>
  );
}

function Secondary(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex h-18 flex-col items-center justify-center gap-1.5 rounded-2xl bg-secondary text-sm font-medium active:bg-accent [&_svg]:size-5"
      {...props}
    />
  );
}
