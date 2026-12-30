import {
  Archive,
  ArchiveRestore,
  ClipboardPaste,
  Eye,
  EyeOff,
  Keyboard as KeyboardIcon,
  Layers,
  Link,
  MonitorPlay,
  MonitorUp,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@repo/ui/components/button";
import { Toaster } from "@repo/ui/components/sonner";

import type { Engine, Removal } from "../core/engine";
import { readDrop } from "../core/drop";
import { openSession, remoteUrl, screenUrl } from "../core/session";
import { isDesktop, isTouch } from "../lib/device";
import { useSnapshot } from "../lib/use-engine";
import { useWakeLock } from "../lib/use-wake-lock";
import { AddSheet } from "../shared/add-sheet";
import { pickBackup, saveBackup } from "../shared/backup";
import { type Action, CommandMenu, MenuKeys } from "../shared/command-menu";
import { copyLink, SCREEN_COPIED } from "../shared/copy-link";
import { usePaste } from "../shared/use-paste";
import { useAddContent } from "../shared/use-add-content";
import { ConnectionButton } from "./connection-button";
import { DeckMenu } from "./deck-menu";
import { combineDisplays } from "./displays";
import { DeckSheet, type DeckTask } from "./deck-sheet";
import { FilterChips } from "./filter-chips";
import { gridColumns, ItemGrid } from "./item-grid";
import { ItemSheet } from "./item-sheet";
import { filterItems, groupsOf, type Sort } from "./filter";
import { keyboardsFor } from "./keyboard";
import { LiveBar } from "./live-bar";
import { TypePad } from "./type-pad";
import { neighbour, useSelection } from "./use-selection";
import { useTyping } from "./use-typing";

const SORT_KEY = "spielenium:sort";
const PAD_KEY = "spielenium:type-pad";
const PAD_MIN_ITEMS = 9;
const UNDO_TOAST = "undo";

let session: Engine | null = null;

export default function RemoteApp({ code }: { code: string }) {
  session ??= openSession("remote", code);
  return <Remote engine={session} />;
}

export function Remote({
  engine,
  onExit,
}: {
  engine: Engine;
  onExit?: () => void;
}) {
  const { deck, decks, room, devices, self, ready } = useSnapshot(engine);
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [onlyFresh, setOnlyFresh] = useState(false);
  const [sort, setSort] = useState<Sort>(
    () => (localStorage.getItem(SORT_KEY) as Sort | null) ?? "label",
  );
  const [isAdding, setIsAdding] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [deckTask, setDeckTask] = useState<DeckTask | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [wantsPad, setWantsPad] = useState(
    () => localStorage.getItem(PAD_KEY) !== "off",
  );
  const { addFiles, addWords } = useAddContent(engine);
  const { paste, nameSheet } = usePaste(engine, true, () => {
    setIsAdding(false);
    setOpenItemId(null);
  });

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
  const selection = useSelection(order, room.live);
  const removals = useRef<Removal[]>([]);
  const display = combineDisplays(
    engine.role === "display" ? [self, ...devices] : devices,
    room.live,
  );
  const openItem = items.find((item) => item.id === openItemId) ?? null;

  useWakeLock();
  useFailureToast(display?.failed ?? null);

  const show = (id: string) => {
    engine.show(id);
    navigator.vibrate?.(12);
    setQuery("");
    onExit?.();
  };

  const type = (key: string) => {
    selection.clear();
    setQuery((current) => {
      const next = current + key.toLowerCase();
      return search(next).length > 0 ? next : current;
    });
  };
  const erase = () => {
    selection.clear();
    setQuery((current) => current.slice(0, -1));
  };
  const clear = () => setQuery("");
  const showBest = () => best && show(best.id);

  const undo = () => {
    const removal = removals.current.pop();
    if (!removal) return;
    engine.undoRemoval(removal);
    toast.success("Brought back.", { id: UNDO_TOAST });
  };

  const remove = (ids: string[]) => {
    const removal = engine.removeItems(ids);
    if (!removal) return;
    removals.current.push(removal);
    const next = neighbour(order, ids);
    if (isDesktop && next) selection.select(next, "single");
    else selection.clear();
    toast(`Removed ${removal.entries.length}.`, {
      id: UNDO_TOAST,
      action: { label: "Undo", onClick: undo },
    });
  };

  const removeOpen = (id: string) => {
    setOpenItemId(neighbour(order, [id]));
    remove([id]);
  };

  const stepOpen = (direction: 1 | -1) => {
    const next = order[order.indexOf(openItemId ?? "") + direction];
    if (!next) return;
    setOpenItemId(next);
    if (isDesktop) selection.select(next, "single");
  };

  const submit = () => {
    if (!selection.cursor) showBest();
    else if (onExit) setOpenItemId(selection.cursor);
    else show(selection.cursor);
  };

  const escape = () => {
    if (query) clear();
    else if (selection.ids.length > 0) selection.clear();
    else onExit?.();
  };

  const togglePad = () => {
    clear();
    setWantsPad(!wantsPad);
    localStorage.setItem(PAD_KEY, wantsPad ? "off" : "on");
  };

  useTyping({
    query,
    hasSelection: selection.ids.length > 0,
    onType: type,
    onErase: erase,
    onEscape: escape,
    onSubmit: submit,
    onPreview: () => setOpenItemId(selection.cursor),
    onMove: (move, isExtending) =>
      selection.move(move, gridColumns(), isExtending),
    onSelectAll: selection.selectAll,
    onRemove: () => remove(selection.ids),
    onUndo: undo,
  });

  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

  const actions: Action[] = [
    { label: "Add content", icon: Plus, run: () => setIsAdding(true) },
    { label: "Paste picture or words", icon: ClipboardPaste, run: paste },
    ...(items.length > 0
      ? [
          {
            label: room.blank ? "Show the screen again" : "Black screen",
            icon: room.blank ? Eye : EyeOff,
            run: () => engine.setBlank(!room.blank),
          },
          {
            label: "Show a random one",
            icon: Shuffle,
            run: () => engine.random(order),
          },
          {
            label: "Show next",
            icon: SkipForward,
            run: () => engine.step(1, order),
          },
          {
            label: "Show previous",
            icon: SkipBack,
            run: () => engine.step(-1, order),
          },
          {
            label: "Mark all as not shown",
            icon: RotateCcw,
            run: () => engine.resetPlayed(),
          },
        ]
      : []),
    ...decks
      .filter(({ id }) => id !== deck?.id)
      .map(({ id, name }) => ({
        label: `Open deck ${name}`,
        icon: Layers,
        run: () => engine.present(id),
      })),
    { label: "New deck", icon: Layers, run: () => setDeckTask("create") },
    ...(deck
      ? [
          {
            label: "Rename deck",
            icon: Pencil,
            run: () => setDeckTask("rename"),
          },
          {
            label: "Back up this deck",
            icon: Archive,
            run: () => void saveBackup(engine, "deck"),
          },
        ]
      : []),
    ...(decks.length > 1
      ? [
          {
            label: "Back up all decks",
            icon: Archive,
            run: () => void saveBackup(engine, "all"),
          },
        ]
      : []),
    {
      label: "Restore a backup",
      icon: ArchiveRestore,
      run: () => pickBackup(addFiles),
    },
    {
      label: "Copy link",
      icon: Link,
      run: () => void copyLink(remoteUrl(engine.code)),
    },
    {
      label: "Copy link for another screen",
      icon: MonitorUp,
      run: () => void copyLink(screenUrl(engine.code), SCREEN_COPIED),
    },
    onExit
      ? { label: "Back to the screen", icon: MonitorPlay, run: onExit }
      : {
          label: "Use this device as the screen",
          icon: MonitorPlay,
          run: () => location.assign(screenUrl(engine.code)),
        },
  ];

  if (!ready) return null;

  return (
    <main
      className="flex h-dvh flex-col overflow-hidden select-none"
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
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
          onTask={setDeckTask}
          onBackup={(scope) => void saveBackup(engine, scope)}
          onRestore={() => pickBackup(addFiles)}
        />
        <div className="ml-auto flex items-center gap-1">
          {!onExit && (
            <ConnectionButton
              engine={engine}
              display={display}
              devices={devices}
            />
          )}
          <IconButton label="Add" onClick={() => setIsAdding(true)}>
            <Plus />
          </IconButton>
          {onExit && (
            <Button
              onClick={onExit}
              className="ml-1 h-11 rounded-full px-5 text-[15px]"
            >
              Done
            </Button>
          )}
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
          ) : selection.ids.length > 1 ? (
            <SelectionPill
              count={selection.ids.length}
              onRemove={() => remove(selection.ids)}
              onClear={selection.clear}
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
              ) : isDesktop ? (
                <Button
                  variant="secondary"
                  onClick={() => setIsMenuOpen(true)}
                  className="h-11 gap-3 rounded-full px-4 text-[15px]"
                >
                  <Search className="size-5" />
                  Search
                  <MenuKeys />
                </Button>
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
          selected={selection.ids}
          cursor={selection.cursor}
          onSelect={selection.select}
          onShow={onExit ? setOpenItemId : show}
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
          isEditor={onExit !== undefined}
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
        onPaste={paste}
      />
      {nameSheet}
      <DeckSheet
        engine={engine}
        deck={deck}
        task={deckTask}
        onClose={() => setDeckTask(null)}
        onCreated={() => setIsAdding(true)}
      />
      <CommandMenu
        engine={engine}
        open={isMenuOpen}
        onOpenChange={setIsMenuOpen}
        placeholder="Search your deck or run a command"
        actions={actions}
        search={search}
        onShow={show}
      />
      <ItemSheet
        engine={engine}
        item={openItem}
        description={
          onExit ? "Changes reach every device." : "Only you can see this."
        }
        isPlayed={openItem !== null && played.has(openItem.id)}
        onShow={show}
        onStep={stepOpen}
        onRemove={removeOpen}
        onClose={() => setOpenItemId(null)}
      />
      {!onExit && <Toaster theme="dark" position="top-center" />}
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

function SelectionPill({
  count,
  onRemove,
  onClear,
}: {
  count: number;
  onRemove: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex h-11 flex-1 items-center gap-3 rounded-full bg-secondary pr-1 pl-5 font-medium">
      {count} selected
      <Button
        variant="destructive"
        onClick={onRemove}
        className="ml-auto h-9 rounded-full px-4"
      >
        Remove
      </Button>
      <button
        type="button"
        aria-label="Clear selection"
        onClick={onClear}
        className="grid size-9 place-items-center rounded-full"
      >
        <X className="size-5" />
      </button>
    </div>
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
    <section className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-end px-6 lg:justify-center pb-[max(2rem,env(safe-area-inset-bottom))]">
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
