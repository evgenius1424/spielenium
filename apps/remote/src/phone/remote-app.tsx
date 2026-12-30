import { Keyboard as KeyboardIcon, Plus, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@repo/ui/components/button";
import { Toaster } from "@repo/ui/components/sonner";

import type { Engine } from "../core/engine";
import { readDrop } from "../core/drop";
import { openSession } from "../core/session";
import { useSnapshot } from "../lib/use-engine";
import { useWakeLock } from "../lib/use-wake-lock";
import { AddSheet } from "../shared/add-sheet";
import { useAddContent } from "../shared/use-add-content";
import { ConnectionButton } from "./connection-button";
import { DeckMenu } from "./deck-menu";
import { FilterChips } from "./filter-chips";
import { ItemGrid } from "./item-grid";
import { ItemSheet } from "./item-sheet";
import { filterItems, groupsOf, type Sort } from "./filter";
import { keyboardsFor } from "./keyboard";
import { LiveBar } from "./live-bar";
import { TypePad } from "./type-pad";
import { useTyping } from "./use-typing";

const SORT_KEY = "spielenium:sort";
const PAD_KEY = "spielenium:type-pad";
const PAD_MIN_ITEMS = 9;
const isTouch = window.matchMedia("(pointer: coarse)").matches;

let session: Engine | null = null;

export default function RemoteApp({ code }: { code: string }) {
  session ??= openSession("remote", code);
  return <Remote engine={session} />;
}

function Remote({ engine }: { engine: Engine }) {
  const { deck, decks, room, devices, ready } = useSnapshot(engine);
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [onlyFresh, setOnlyFresh] = useState(false);
  const [sort, setSort] = useState<Sort>(
    () => (localStorage.getItem(SORT_KEY) as Sort | null) ?? "label",
  );
  const [isAdding, setIsAdding] = useState(false);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [wantsPad, setWantsPad] = useState(
    () => localStorage.getItem(PAD_KEY) !== "off",
  );
  const { addFiles, addWords } = useAddContent(engine);

  const items = useMemo(() => deck?.items ?? [], [deck]);
  const played = useMemo(() => new Set(room.played), [room.played]);
  const groups = useMemo(() => groupsOf(items), [items]);
  const activeGroup = group && groups.includes(group) ? group : null;
  const search = useCallback(
    (text: string) =>
      filterItems(items, {
        query: text,
        group: activeGroup,
        played: onlyFresh ? played : null,
        sort,
      }),
    [items, activeGroup, onlyFresh, played, sort],
  );
  const pool = useMemo(() => search(""), [search]);
  const visible = useMemo(() => search(query), [search, query]);
  const best = query ? (visible[0] ?? null) : null;
  const keyboards = useMemo(
    () => (isTouch ? keyboardsFor(items, navigator.language) : []),
    [items],
  );
  const canPad = keyboards.length > 0 && items.length >= PAD_MIN_ITEMS;
  const hasPad = canPad && wantsPad;
  const order = useMemo(() => visible.map((item) => item.id), [visible]);
  const display = devices.find((device) => device.role === "display");
  const openItem = items.find((item) => item.id === openItemId) ?? null;

  useWakeLock();
  useFailureToast(display?.failed ?? null);

  const show = (id: string) => {
    engine.show(id);
    navigator.vibrate?.(12);
    setQuery("");
  };

  const type = (key: string) =>
    setQuery((current) => {
      const next = current + key.toLowerCase();
      return search(next).length > 0 ? next : current;
    });
  const erase = () => setQuery((current) => current.slice(0, -1));
  const clear = () => setQuery("");
  const showBest = () => best && show(best.id);

  const togglePad = () => {
    clear();
    setWantsPad(!wantsPad);
    localStorage.setItem(PAD_KEY, wantsPad ? "off" : "on");
  };

  useTyping({
    query,
    onType: type,
    onErase: erase,
    onClear: clear,
    onSubmit: showBest,
  });

  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

  if (!ready) return null;

  return (
    <main
      className="flex h-dvh flex-col overflow-hidden select-none"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void readDrop(event.dataTransfer).then(addFiles);
      }}
    >
      <header className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <DeckMenu
          engine={engine}
          deck={deck}
          decks={decks}
          sort={sort}
          onSortChange={changeSort}
          onAdd={() => setIsAdding(true)}
        />
        <div className="ml-auto flex items-center gap-1">
          <ConnectionButton engine={engine} devices={devices} />
          <IconButton label="Add" onClick={() => setIsAdding(true)}>
            <Plus />
          </IconButton>
        </div>
      </header>

      {items.length > 0 && (
        <div className="flex items-center gap-2 pr-3 pb-2 pl-3">
          {isSearching ? (
            <SearchField
              value={query}
              onChange={setQuery}
              onSubmit={showBest}
              onClose={() => {
                setQuery("");
                setIsSearching(false);
              }}
            />
          ) : query ? (
            <QueryPill query={query} count={visible.length} onClear={clear} />
          ) : (
            <>
              {canPad ? (
                <IconButton
                  label="Keyboard"
                  aria-pressed={wantsPad}
                  onClick={togglePad}
                >
                  <KeyboardIcon />
                </IconButton>
              ) : (
                <IconButton label="Search" onClick={() => setIsSearching(true)}>
                  <Search />
                </IconButton>
              )}
              <FilterChips
                groups={groups}
                group={activeGroup}
                onGroupChange={setGroup}
                onlyFresh={onlyFresh}
                onOnlyFreshChange={setOnlyFresh}
                freshCount={items.filter((item) => !played.has(item.id)).length}
                total={items.length}
              />
            </>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyDeck onAdd={() => setIsAdding(true)} />
      ) : (
        <ItemGrid
          engine={engine}
          items={visible}
          live={room.live}
          delivered={display?.showing === room.live}
          played={played}
          hasRail={sort === "label" && !query && !hasPad}
          query={query}
          onShow={show}
          onOpen={setOpenItemId}
        />
      )}

      {items.length > 0 && (
        <LiveBar
          engine={engine}
          item={items.find((item) => item.id === room.live) ?? null}
          room={room}
          display={display}
          order={order}
          best={best}
          onShowBest={showBest}
        >
          {hasPad && (
            <TypePad
              keyboards={keyboards}
              items={pool}
              query={query}
              onType={type}
              onErase={erase}
            />
          )}
        </LiveBar>
      )}

      <AddSheet
        open={isAdding}
        onOpenChange={setIsAdding}
        onFiles={(files) => {
          setIsAdding(false);
          void addFiles(files);
        }}
        onWords={(text) => {
          setIsAdding(false);
          void addWords(text);
        }}
      />
      <ItemSheet
        engine={engine}
        item={openItem}
        isPlayed={openItem !== null && played.has(openItem.id)}
        onShow={show}
        onClose={() => setOpenItemId(null)}
      />
      <Toaster theme="dark" position="top-center" />
    </main>
  );
}

function IconButton({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label={label}
      className="size-11 rounded-full [&_svg]:size-5"
      {...props}
    />
  );
}

function QueryPill({
  query,
  count,
  onClear,
}: {
  query: string;
  count: number;
  onClear: () => void;
}) {
  return (
    <div className="flex h-11 flex-1 items-center gap-3 rounded-full bg-secondary pr-1 pl-5">
      <span
        className="truncate text-xl font-semibold uppercase"
        data-testid="query"
      >
        {query}
      </span>
      <span className="text-muted-foreground tabular-nums">
        {count === 1 ? "1 match" : `${count} matches`}
      </span>
      <button
        type="button"
        aria-label="Clear"
        onClick={onClear}
        className="ml-auto grid size-9 place-items-center rounded-full"
      >
        <X className="size-5" />
      </button>
    </div>
  );
}

function SearchField({
  value,
  onChange,
  onSubmit,
  onClose,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex h-11 flex-1 items-center gap-2 rounded-full bg-secondary pr-1 pl-4">
      <Search className="size-5 shrink-0 text-muted-foreground" />
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && onSubmit()}
        enterKeyHint="go"
        placeholder="A letter or two is enough"
        aria-label="Search"
        autoCorrect="off"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
      />
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="grid size-9 place-items-center rounded-full"
      >
        <X className="size-5" />
      </button>
    </div>
  );
}

function EmptyDeck({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="flex flex-1 flex-col justify-end px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
        What goes on the screen?
      </h1>
      <p className="mt-3 text-lg leading-snug text-muted-foreground">
        Add photos, videos, a ZIP of folders or a list of words. They stay on
        your devices.
      </p>
      <Button onClick={onAdd} className="mt-6 h-14 w-full rounded-2xl text-lg">
        <Plus className="size-5" />
        Add content
      </Button>
    </section>
  );
}

function useFailureToast(failedId: string | null): void {
  useEffect(() => {
    if (failedId) toast.error("The screen can't display this file.");
  }, [failedId]);
}
