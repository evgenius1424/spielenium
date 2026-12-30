import { useEffect, useEffectEvent } from "react";

import type { Move } from "./use-selection";

const MOVES: Record<string, Move> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  Home: "start",
  End: "end",
};

export type TypingKeys = {
  query: string;
  hasSelection: boolean;
  onType: (key: string) => void;
  onErase: () => void;
  onEscape: () => void;
  onSubmit: () => void;
  onPreview: () => void;
  onMove: (move: Move, isExtending: boolean) => void;
  onSelectAll: () => void;
  onRemove: () => void;
  onUndo: () => void;
};

export function useTyping(keys: TypingKeys): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (isBusy(event.target)) return;
    const action = actionFor(event, keys);
    if (!action) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => press(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

function actionFor(
  event: KeyboardEvent,
  keys: TypingKeys,
): (() => void) | undefined {
  const { key } = event;
  if (event.altKey) return undefined;
  if (event.metaKey || event.ctrlKey) {
    if (event.shiftKey) return undefined;
    if (key.toLowerCase() === "a") return keys.onSelectAll;
    if (key.toLowerCase() === "z") return keys.onUndo;
    if (key === "Backspace" && keys.hasSelection && !event.repeat)
      return keys.onRemove;
    return undefined;
  }
  const move = MOVES[key];
  if (move) return () => keys.onMove(move, event.shiftKey);
  if (/^[\p{L}\p{N}]$/u.test(key)) return () => keys.onType(key);
  if (key === "Escape") return keys.onEscape;
  if (key === "Delete" || key === "Backspace") {
    if (keys.query && key === "Backspace") return keys.onErase;
    return keys.hasSelection && !event.repeat ? keys.onRemove : undefined;
  }
  if (!keys.query && isOtherControl(event.target)) return undefined;
  if (key === "Enter" && (keys.query || keys.hasSelection))
    return keys.onSubmit;
  if (key === " " && keys.query) return () => keys.onType(" ");
  if (key === " " && keys.hasSelection) return keys.onPreview;
  return undefined;
}

function isBusy(target: EventTarget | null): boolean {
  return (
    document.querySelector("[role=dialog], [role=menu]") !== null ||
    (target instanceof Element && target.closest("input, textarea") !== null)
  );
}

function isOtherControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("button:not([data-item]), a") !== null
  );
}
