import { Play } from "lucide-react";
import { memo, useEffect, useMemo, useRef } from "react";

import { cn } from "@repo/ui/lib/utils";

import type { Engine } from "../core/engine";
import type { Item } from "../core/types";
import { isDesktop } from "../lib/device";
import { useBlobUrl } from "../lib/use-blob-url";
import { letterOf } from "./filter";
import { LetterRail } from "./letter-rail";
import { usePress } from "./use-press";
import type { SelectMode } from "./use-selection";

const RAIL_MIN_ITEMS = 24;
const GRID_ID = "item-grid";

export function gridColumns(): number {
  const grid = document.getElementById(GRID_ID);
  if (!grid) return 1;
  return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
}

export function ItemGrid({
  engine,
  items,
  live,
  delivered,
  played,
  hasRail,
  query,
  selected,
  cursor,
  onSelect,
  onShow,
  onOpen,
}: {
  engine: Engine;
  items: Item[];
  live: string | null;
  delivered: boolean;
  played: Set<string>;
  hasRail: boolean;
  query: string;
  selected: string[];
  cursor: string | null;
  onSelect: (id: string, mode: SelectMode) => void;
  onShow: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const showsRail = hasRail && items.length >= RAIL_MIN_ITEMS;
  const letters = useMemo(() => firstByLetter(items), [items]);
  const isTextOnly = items.every((item) => item.kind === "text");

  useEffect(() => {
    if (query) scrollRef.current?.scrollTo({ top: 0 });
    else if (live) scrollTo(scrollRef.current, live, "nearest");
  }, [live, query]);

  useEffect(() => {
    if (cursor) scrollTo(scrollRef.current, cursor, "nearest");
  }, [cursor]);

  const select = (event: React.MouseEvent) => {
    const id = (event.target as Element)
      .closest("[data-item]")
      ?.getAttribute("data-item");
    if (!id || !isDesktop) return;
    const isToggle = event.metaKey || event.ctrlKey;
    onSelect(id, event.shiftKey ? "range" : isToggle ? "toggle" : "single");
    if (event.shiftKey || isToggle) event.stopPropagation();
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        id={GRID_ID}
        onClickCapture={select}
        className={cn(
          "no-scrollbar grid h-full auto-rows-min gap-2 overflow-y-auto overscroll-contain px-3 pt-1 pb-4",
          isTextOnly
            ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6"
            : "grid-cols-3 sm:grid-cols-5 lg:grid-cols-8",
          showsRail && "pr-9",
        )}
      >
        {items.map((item) => (
          <Tile
            key={item.id}
            engine={engine}
            item={item}
            state={item.id !== live ? "idle" : delivered ? "live" : "sending"}
            isPlayed={played.has(item.id)}
            isSelected={selected.includes(item.id)}
            onShow={onShow}
            onOpen={onOpen}
          />
        ))}
        {items.length === 0 && (
          <p className="col-span-full py-16 text-center text-muted-foreground">
            Nothing matches. Try another filter.
          </p>
        )}
      </div>
      {showsRail && (
        <LetterRail
          letters={[...letters.keys()]}
          onPick={(letter) =>
            scrollTo(scrollRef.current, letters.get(letter)!, "start")
          }
        />
      )}
    </div>
  );
}

type TileState = "idle" | "sending" | "live";

const Tile = memo(function Tile({
  engine,
  item,
  state,
  isPlayed,
  isSelected,
  onShow,
  onOpen,
}: {
  engine: Engine;
  item: Item;
  state: TileState;
  isPlayed: boolean;
  isSelected: boolean;
  onShow: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const press = usePress(
    () => onShow(item.id),
    () => onOpen(item.id),
  );
  const isDimmed = isPlayed && state === "idle";

  return (
    <button
      type="button"
      data-item={item.id}
      data-state={state}
      data-selected={isSelected}
      aria-current={state !== "idle"}
      className={cn(
        "relative scroll-my-3 after:pointer-events-none after:absolute after:inset-0 after:rounded-xl after:border-3 after:border-white after:opacity-0 data-[selected=true]:opacity-100 data-[selected=true]:after:opacity-100 overflow-hidden rounded-xl bg-card text-left outline-2 outline-offset-2 outline-transparent transition-[opacity,scale] active:scale-95",
        isDimmed && "opacity-40",
        state === "live" && "outline-live",
        state === "sending" && "animate-pulse outline-live/50",
      )}
      style={{ WebkitTouchCallout: "none" }}
      {...press}
    >
      {item.kind === "text" ? (
        <span className="flex min-h-14 items-center px-3 py-2 text-[17px] leading-tight font-medium break-words hyphens-auto">
          {item.label}
        </span>
      ) : (
        <>
          <Thumb engine={engine} item={item} />
          <span className="block truncate px-2 py-1.5 text-[13px] font-medium">
            {item.label}
          </span>
        </>
      )}
    </button>
  );
});

export function Thumb({
  engine,
  item,
  className,
}: {
  engine: Engine;
  item: Item;
  className?: string;
}) {
  const url = useBlobUrl(engine, (item.thumb ?? item.media)?.hash);
  const source =
    item.kind === "video" && !item.thumb ? null : (url ?? item.url);
  return (
    <span
      className={cn(
        "relative grid aspect-square place-items-center overflow-hidden bg-muted",
        className,
      )}
    >
      {source && item.kind !== "text" && (
        <img
          src={source}
          alt=""
          draggable={false}
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {item.kind === "video" && (
        <span className="absolute right-1.5 bottom-1.5 grid size-6 place-items-center rounded-full bg-black/60">
          <Play className="size-3 fill-white text-white" />
        </span>
      )}
      {item.kind === "text" && (
        <span className="text-lg font-semibold">Aa</span>
      )}
    </span>
  );
}

function firstByLetter(items: Item[]): Map<string, string> {
  const letters = new Map<string, string>();
  for (const item of items) {
    const letter = letterOf(item.label);
    if (!letters.has(letter)) letters.set(letter, item.id);
  }
  return letters;
}

function scrollTo(
  container: HTMLElement | null,
  itemId: string,
  block: ScrollLogicalPosition,
): void {
  container
    ?.querySelector(`[data-item="${CSS.escape(itemId)}"]`)
    ?.scrollIntoView({ block });
}
