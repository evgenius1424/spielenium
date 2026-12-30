import { Delete } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@repo/ui/lib/utils";

import type { Item } from "../core/types";
import { isWordStart } from "./filter";
import type { Keyboard } from "./keyboard";

export function TypePad({
  keyboards,
  items,
  query,
  onType,
  onErase,
}: {
  keyboards: Keyboard[];
  items: Item[];
  query: string;
  onType: (key: string) => void;
  onErase: () => void;
}) {
  const [selected, setSelected] = useState(0);
  const index = selected % keyboards.length;
  const rows = keyboards[index]!.rows;
  const next = keyboards[(index + 1) % keyboards.length]!;
  const likely = useMemo(
    () =>
      new Set(
        rows
          .flat()
          .filter((key) =>
            items.some((item) => isWordStart(item, query + key)),
          ),
      ),
    [rows, items, query],
  );

  return (
    <div
      data-testid="type-pad"
      className="-mx-1.5 mt-2 flex touch-none flex-col gap-1.5"
    >
      {rows.map((row, position) => {
        const isLast = position === rows.length - 1;
        return (
          <div key={row.join("")} className="flex justify-center gap-1">
            {isLast && keyboards.length > 1 && (
              <Key
                label={`Switch to ${next.name}`}
                onPress={() => setSelected(index + 1)}
                className="max-w-14 flex-[1.4] bg-card text-sm"
              >
                {next.name}
              </Key>
            )}
            {row.map((key) => (
              <Key
                key={key}
                label={key.toUpperCase()}
                onPress={() => onType(key)}
                className={cn(!likely.has(key) && "bg-card text-white/25")}
              >
                {key.toUpperCase()}
              </Key>
            ))}
            {isLast && (
              <Key
                label="Erase"
                onPress={onErase}
                className={cn(
                  "max-w-14 flex-[1.4] bg-card",
                  !query && "text-white/25",
                )}
              >
                <Delete className="size-6" />
              </Key>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Key({
  label,
  className,
  onPress,
  children,
}: {
  label: string;
  className?: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        navigator.vibrate?.(5);
        onPress();
      }}
      onClick={(event) => event.detail === 0 && onPress()}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        "grid h-11 max-w-10 min-w-0 flex-1 place-items-center rounded-lg bg-secondary text-xl font-medium active:bg-primary active:text-primary-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
