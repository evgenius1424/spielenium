import { lazy, Suspense, useEffect, useMemo, useState } from "react";

import {
  Archive,
  ArchiveRestore,
  ClipboardPaste,
  Expand,
  Eye,
  EyeOff,
  Link,
  ListChecks,
  MonitorPlay,
  MonitorUp,
  Plus,
} from "lucide-react";

import { Toaster } from "@repo/ui/components/sonner";

import { readDrop } from "../core/drop";
import {
  displayRoom,
  openSession,
  remoteUrl,
  resetDisplayRoom,
  screenUrl,
} from "../core/session";
import { useSnapshot } from "../lib/use-engine";
import { isDesktop } from "../lib/device";
import { useWakeLock } from "../lib/use-wake-lock";
import { AddSheet } from "../shared/add-sheet";
import { CodeForm } from "../phone/code-form";
import { copyLink, SCREEN_COPIED } from "../shared/copy-link";
import { Sheet } from "../shared/sheet";
import { pickBackup, saveBackup } from "../shared/backup";
import { type Action, CommandMenu, MenuKeys } from "../shared/command-menu";
import { usePaste } from "../shared/use-paste";
import { useAddContent } from "../shared/use-add-content";
import { Overlay } from "./overlay";
import { Pairing } from "./pairing";
import { Stage } from "./stage";

const OVERLAY_MS = 2_500;
const EDITOR_ID = "deck-editor";

const Remote = lazy(async () => ({
  default: (await import("../phone/remote-app")).Remote,
}));

const engine = openSession("display", displayRoom());
history.replaceState(null, "", `/${engine.code}`);

export default function DisplayApp() {
  const { room, deck, devices, ready } = useSnapshot(engine);
  const [isDropping, setIsDropping] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isOpeningRoom, setIsOpeningRoom] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { addFiles, addWords } = useAddContent(engine);
  const isActive = useRecentActivity();
  const linked = devices.some(({ role }) => role === "remote");
  const live = useMemo(
    () => deck?.items.find((item) => item.id === room.live) ?? null,
    [deck, room.live],
  );
  const url = remoteUrl(engine.code);

  const isOnlyScreen = !devices.some(({ role }) => role === "display");
  const [lastLive, setLastLive] = useState(room.live);
  if (room.live !== lastLive) {
    setLastLive(room.live);
    if (room.live && isOnlyScreen) setIsEditing(false);
  }

  useWakeLock();
  useKeyboard();

  const { paste, nameSheet } = usePaste(engine, !isEditing, () =>
    setIsAdding(false),
  );

  const drop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDropping(false);
    setIsAdding(false);
    void readDrop(event.dataTransfer).then(addFiles);
  };

  const startOver = () => {
    resetDisplayRoom();
    location.assign("/screen");
  };

  const actions: Action[] = [
    { label: "Add content", icon: Plus, run: () => setIsAdding(true) },
    { label: "Paste picture or words", icon: ClipboardPaste, run: paste },
    {
      label: "Edit deck",
      icon: ListChecks,
      run: () => setIsEditing(true),
    },
    ...(deck
      ? [
          {
            label: "Back up this deck",
            icon: Archive,
            run: () => void saveBackup(engine, "deck"),
          },
        ]
      : []),
    {
      label: "Restore a backup",
      icon: ArchiveRestore,
      run: () => pickBackup(addFiles),
    },
    { label: "Copy link", icon: Link, run: () => void copyLink(url) },
    { label: "Full screen", icon: Expand, keys: "F", run: toggleFullscreen },
    {
      label: room.blank ? "Show the screen again" : "Black screen",
      icon: room.blank ? Eye : EyeOff,
      keys: "B",
      run: () => engine.setBlank(!room.blank),
    },
    {
      label: "Copy link for another screen",
      icon: MonitorUp,
      run: () => void copyLink(screenUrl(engine.code), SCREEN_COPIED),
    },
    {
      label: "Continue a room from another device",
      icon: MonitorPlay,
      run: () => setIsOpeningRoom(true),
    },
    { label: "New room", icon: MonitorPlay, run: startOver },
  ];

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setIsDropping(true);
      }}
      onDragLeave={() => setIsDropping(false)}
      onDrop={drop}
    >
      <main
        className="relative h-dvh w-full overflow-hidden bg-black text-white select-none"
        style={{ cursor: isActive ? "default" : "none" }}
        onDoubleClick={toggleFullscreen}
      >
        <Stage
          engine={engine}
          item={live}
          blank={room.blank}
          paused={room.paused}
        />
        {ready && !live && !room.blank && (
          <Pairing
            url={url}
            code={engine.code}
            linked={linked}
            count={deck?.items.length ?? 0}
            onAdd={() => setIsAdding(true)}
            onEdit={() => setIsEditing(true)}
            onCopy={() => void copyLink(url)}
            onOpenRoom={() => setIsOpeningRoom(true)}
          />
        )}
        {live && isActive && (
          <Overlay url={url} code={engine.code} linked={linked} />
        )}
        {isActive && (
          <div className="absolute right-6 bottom-6 flex gap-2 text-sm">
            {live && (
              <>
                <ChromeButton onClick={() => setIsAdding(true)}>
                  Add content
                </ChromeButton>
                <ChromeButton onClick={() => setIsEditing(true)}>
                  Edit deck
                </ChromeButton>
                <ChromeButton onClick={() => void copyLink(url)}>
                  Copy link
                </ChromeButton>
              </>
            )}
            <ChromeButton onClick={startOver}>New room</ChromeButton>
            <ChromeButton onClick={toggleFullscreen}>Full screen</ChromeButton>
            {isDesktop && (
              <ChromeButton
                aria-label="Command menu"
                onClick={() => setIsMenuOpen(true)}
              >
                <MenuKeys />
              </ChromeButton>
            )}
          </div>
        )}
        {isDropping && (
          <div className="pointer-events-none absolute inset-6 grid place-items-center rounded-3xl border-2 border-dashed border-white/60 bg-black/70 text-3xl font-medium">
            Drop to add to the deck
          </div>
        )}
      </main>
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
      >
        <button
          type="button"
          onClick={() => {
            setIsAdding(false);
            setIsEditing(true);
          }}
          className="mt-4 block w-full text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          See and edit everything in the deck
        </button>
      </AddSheet>
      {nameSheet}
      <Sheet
        open={isOpeningRoom}
        onOpenChange={setIsOpeningRoom}
        title="Continue a room here"
        description="Enter the room's code. This device becomes its screen, and other screens can stay open or be closed."
      >
        <CodeForm toUrl={screenUrl} />
      </Sheet>
      {isEditing ? (
        <div
          id={EDITOR_ID}
          className="fixed inset-0 z-40 animate-in bg-background duration-200 fade-in"
        >
          <Suspense fallback={null}>
            <Remote engine={engine} onExit={() => setIsEditing(false)} />
          </Suspense>
        </div>
      ) : (
        <CommandMenu
          engine={engine}
          open={isMenuOpen}
          onOpenChange={setIsMenuOpen}
          placeholder="What do you want to do?"
          actions={actions}
        />
      )}
      <Toaster theme="dark" position="top-center" />
    </div>
  );
}

function ChromeButton(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="rounded-full bg-white/12 px-4 py-2 font-medium text-white/80 backdrop-blur-md transition-colors hover:bg-white/25 hover:text-white"
      onDoubleClick={(event) => event.stopPropagation()}
      {...props}
    />
  );
}

function useRecentActivity(): boolean {
  const [isActive, setIsActive] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIsActive(true);
      clearTimeout(timer);
      timer = setTimeout(() => setIsActive(false), OVERLAY_MS);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, []);
  return isActive;
}

function useKeyboard(): void {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.getElementById(EDITOR_ID)) return;
      if (isTyping(event.target)) return;
      if (event.key === "Enter" && isControl(event.target)) return;
      const action = {
        ArrowRight: () => engine.step(1),
        PageDown: () => engine.step(1),
        ArrowLeft: () => engine.step(-1),
        PageUp: () => engine.step(-1),
        b: () => engine.setBlank(!engine.getSnapshot().room.blank),
        ".": () => engine.setBlank(!engine.getSnapshot().room.blank),
        f: toggleFullscreen,
        Enter: toggleFullscreen,
      }[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("input, textarea, [role=dialog]") !== null
  );
}

function isControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button, a") !== null;
}

function toggleFullscreen(): void {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
  change?.catch(() => undefined);
}
