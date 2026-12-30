import { useCallback, useEffect, useMemo, useState } from "react";

import { importFiles } from "../core/import";
import {
  displayRoom,
  openSession,
  remoteUrl,
  resetDisplayRoom,
} from "../core/session";
import { useSnapshot } from "../lib/use-engine";
import { useWakeLock } from "../lib/use-wake-lock";
import { Overlay } from "./overlay";
import { Pairing } from "./pairing";
import { Stage } from "./stage";

const OVERLAY_MS = 2_500;

const engine = openSession("display", displayRoom());

export default function DisplayApp() {
  const { room, deck, linked, ready } = useSnapshot(engine);
  const [isDropping, setIsDropping] = useState(false);
  const isActive = useRecentActivity();
  const live = useMemo(
    () => deck?.items.find((item) => item.id === room.live) ?? null,
    [deck, room.live],
  );
  const url = remoteUrl(engine.code);

  useWakeLock();
  useKeyboard();

  const drop = useCallback(async (event: React.DragEvent) => {
    event.preventDefault();
    setIsDropping(false);
    await importFiles(
      [...event.dataTransfer.files],
      ({ items, blobs }) => engine.addItems(items, blobs),
      () => undefined,
    );
  }, []);

  const startOver = () => {
    resetDisplayRoom();
    location.reload();
  };

  return (
    <main
      className="relative h-dvh w-full overflow-hidden bg-black text-white select-none"
      style={{ cursor: isActive ? "default" : "none" }}
      onDoubleClick={toggleFullscreen}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDropping(true);
      }}
      onDragLeave={() => setIsDropping(false)}
      onDrop={drop}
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
        />
      )}
      {live && isActive && (
        <Overlay url={url} code={engine.code} linked={linked} />
      )}
      {isActive && (
        <div className="absolute right-6 bottom-6 flex gap-2 text-sm">
          <ChromeButton onClick={startOver}>New room</ChromeButton>
          <ChromeButton onClick={toggleFullscreen}>Full screen</ChromeButton>
        </div>
      )}
      {isDropping && (
        <div className="pointer-events-none absolute inset-6 grid place-items-center rounded-3xl border-2 border-dashed border-white/60 bg-black/70 text-3xl font-medium">
          Drop to add to the deck
        </div>
      )}
    </main>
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

function toggleFullscreen(): void {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
  change?.catch(() => undefined);
}
