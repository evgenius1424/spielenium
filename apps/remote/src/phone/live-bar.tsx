import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pause,
  Play,
  Shuffle,
} from "lucide-react";

import { cn } from "@repo/ui/lib/utils";

import type { Engine } from "../core/engine";
import type { Item, RoomState, Status } from "../core/types";
import { isDesktop } from "../lib/device";
import { Thumb } from "./item-grid";

export function LiveBar({
  engine,
  item,
  room,
  display,
  order,
  isEditor,
  best,
  onShowBest,
  children,
}: {
  engine: Engine;
  item: Item | null;
  room: RoomState;
  display: Status | undefined;
  order: string[];
  isEditor: boolean;
  best: Item | null;
  onShowBest: () => void;
  children?: React.ReactNode;
}) {
  const isDelivered = item !== null && display?.showing === item.id;
  const hide = (
    <Control
      label={room.blank ? "Show again" : "Hide from screen"}
      isActive={room.blank}
      onClick={() => engine.setBlank(!room.blank)}
      className={children ? "h-12 w-14 flex-none" : undefined}
    >
      {room.blank ? <Eye /> : <EyeOff />}
    </Control>
  );
  return (
    <footer
      className={cn(
        !children && "lg:flex lg:items-center lg:justify-between lg:gap-8",
        "border-t bg-card px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
      )}
    >
      <div className="flex h-12 min-w-0 flex-1 items-center gap-3">
        {best ? (
          <button
            type="button"
            data-testid="show-best"
            onClick={onShowBest}
            className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl bg-primary px-4 has-[img]:pl-1.5 text-left text-lg font-semibold text-primary-foreground active:scale-[0.98]"
          >
            {best.kind !== "text" && (
              <Thumb
                engine={engine}
                item={best}
                className="size-9 shrink-0 rounded-xl bg-black/10"
              />
            )}
            <span className="truncate">Show {best.label}</span>
          </button>
        ) : item ? (
          <>
            <Thumb
              engine={engine}
              item={item}
              className="size-12 shrink-0 rounded-lg"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] leading-tight font-semibold">
                {item.label}
              </p>
              <p
                className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"
                data-testid="delivery"
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    isDelivered && !room.blank ? "bg-live" : "bg-white/30",
                  )}
                />
                {describe(display, isDelivered, room.blank)}
              </p>
            </div>
            {item.kind === "video" && (
              <Control
                label={room.paused ? "Play video" : "Pause video"}
                onClick={() => engine.setPaused(!room.paused)}
                className="h-12 w-14 flex-none"
              >
                {room.paused ? <Play /> : <Pause />}
              </Control>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">
            {isEditor
              ? isDesktop
                ? "Arrows move, Enter opens, Delete removes."
                : "Pick an item to rename, show or remove it."
              : children
                ? "Type a letter or tap to show."
                : isDesktop
                  ? "Type a name and press Enter, or click to show."
                  : "Tap to show. Hold for a private look."}
          </p>
        )}
        {children && <div className="ml-auto">{hide}</div>}
      </div>
      {children || (
        <div className="mt-3 flex gap-2 lg:mt-0 lg:w-96">
          <Control label="Previous" onClick={() => engine.step(-1, order)}>
            <ChevronLeft />
          </Control>
          {hide}
          <Control label="Random" onClick={() => engine.random(order)}>
            <Shuffle />
          </Control>
          <Control label="Next" onClick={() => engine.step(1, order)}>
            <ChevronRight />
          </Control>
        </div>
      )}
    </footer>
  );
}

function Control({
  label,
  isActive = false,
  className,
  onClick,
  children,
}: {
  label: string;
  isActive?: boolean;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isActive}
      onClick={() => {
        navigator.vibrate?.(8);
        onClick();
      }}
      className={cn(
        "grid h-14 flex-1 place-items-center rounded-2xl bg-secondary transition-[scale,background-color] active:scale-95 active:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground [&_svg]:size-6",
        className,
      )}
    >
      {children}
    </button>
  );
}

function describe(
  display: Status | undefined,
  isDelivered: boolean,
  isBlank: boolean,
): string {
  if (!display) return "Appears when the screen is back";
  if (isBlank) return "Hidden, the screen is black";
  if (display.needsTap) return "Playing muted. Click the screen for sound";
  return isDelivered ? "On screen" : "Sending…";
}
