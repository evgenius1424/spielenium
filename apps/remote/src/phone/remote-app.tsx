import { Plus, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@repo/ui/components/button";
import { Toaster } from "@repo/ui/components/sonner";

import type { Engine } from "../core/engine";
import { importFiles, parseList } from "../core/import";
import { openSession } from "../core/session";
import { useSnapshot } from "../lib/use-engine";
import { useWakeLock } from "../lib/use-wake-lock";
import { AddSheet } from "./add-sheet";
import { ConnectionButton } from "./connection-button";
import { DeckMenu } from "./deck-menu";
import { FilterChips } from "./filter-chips";
import { ItemGrid } from "./item-grid";
import { ItemSheet } from "./item-sheet";
import { filterItems, groupsOf, type Sort } from "./filter";
import { LiveBar } from "./live-bar";

const SORT_KEY = "spielenium:sort";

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
  const deferredQuery = useDeferredValue(query);

  const items = useMemo(() => deck?.items ?? [], [deck]);
  const played = useMemo(() => new Set(room.played), [room.played]);
  const groups = useMemo(() => groupsOf(items), [items]);
  const activeGroup = group && groups.includes(group) ? group : null;
  const visible = useMemo(
    () =>
      filterItems(items, {
        query: deferredQuery,
        group: activeGroup,
        played: onlyFresh ? played : null,
        sort,
      }),
    [items, deferredQuery, activeGroup, onlyFresh, played, sort],
  );
  const order = useMemo(() => visible.map((item) => item.id), [visible]);
  const display = devices.find((device) => device.role === "display");
  const openItem = items.find((item) => item.id === openItemId) ?? null;

  useWakeLock();
  useFailureToast(display?.failed ?? null);

  const show = (id: string) => {
    engine.show(id);
    navigator.vibrate?.(12);
  };

  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

  const addFiles = async (files: File[]) => {
    setIsAdding(false);
    if (files.length === 0) return;
    const id = toast.loading("Preparing your files…");
    const { added, failed } = await importFiles(
      files,
      (batch) => engine.addItems(batch.items, batch.blobs),
      (done, total) => {
        if (total > 0) toast.loading(`Adding ${done} of ${total}…`, { id });
      },
    );
    const skipped = failed > 0 ? ` ${failed} couldn't be read.` : "";
    if (added > 0) toast.success(`Added ${added}.${skipped}`, { id });
    else toast.error(`Nothing was added.${skipped}`, { id });
  };

  const addWords = async (text: string) => {
    setIsAdding(false);
    const words = parseList(text);
    await engine.addItems(words, new Map());
    toast.success(`Added ${words.length}.`);
  };

  if (!ready) return null;

  return (
    <main
      className="flex h-dvh flex-col overflow-hidden select-none"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void addFiles([...event.dataTransfer.files]);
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
              onClose={() => {
                setQuery("");
                setIsSearching(false);
              }}
            />
          ) : (
            <>
              <IconButton label="Search" onClick={() => setIsSearching(true)}>
                <Search />
              </IconButton>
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
          hasRail={sort === "label" && !deferredQuery}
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
        />
      )}

      <AddSheet
        open={isAdding}
        onOpenChange={setIsAdding}
        onFiles={(files) => void addFiles(files)}
        onWords={(text) => void addWords(text)}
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

function SearchField({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex h-11 flex-1 items-center gap-2 rounded-full bg-secondary pr-1 pl-4">
      <Search className="size-5 shrink-0 text-muted-foreground" />
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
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
