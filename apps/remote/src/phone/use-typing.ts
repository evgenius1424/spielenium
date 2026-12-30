import { useEffect, useEffectEvent } from "react";

export function useTyping({
  query,
  onType,
  onErase,
  onClear,
  onSubmit,
  onExit,
}: {
  query: string;
  onType: (key: string) => void;
  onErase: () => void;
  onClear: () => void;
  onSubmit: () => void;
  onExit?: () => void;
}): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.defaultPrevented || event.isComposing) return;
    if (isBusy(event.target)) return;
    if (/^[\p{L}\p{N}]$/u.test(event.key)) onType(event.key);
    else if (!query && event.key === "Escape" && onExit) onExit();
    else if (!query) return;
    else if (event.key === " ") onType(" ");
    else if (event.key === "Backspace") onErase();
    else if (event.key === "Escape") onClear();
    else if (event.key === "Enter") onSubmit();
    else return;
    event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => press(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

function isBusy(target: EventTarget | null): boolean {
  return (
    document.querySelector("[role=dialog], [role=menu]") !== null ||
    (target instanceof Element && target.closest("input, textarea") !== null)
  );
}
