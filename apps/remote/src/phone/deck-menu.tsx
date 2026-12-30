import {
  Check,
  ChevronDown,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import { cn } from "@repo/ui/lib/utils";

import type { Engine, Snapshot } from "../core/engine";
import type { Deck } from "../core/types";
import type { Sort } from "./filter";

const ITEM_CLASS = "min-h-11 gap-3 rounded-lg px-3 text-base";

export function DeckMenu({
  engine,
  deck,
  decks,
  sort,
  onSortChange,
  onAdd,
}: {
  engine: Engine;
  deck: Deck | null;
  decks: Snapshot["decks"];
  sort: Sort;
  onSortChange: (sort: Sort) => void;
  onAdd: () => void;
}) {
  const create = () => {
    const name = window.prompt("Name the new deck", "Game night");
    if (!name?.trim()) return;
    engine.createDeck(name.trim());
    onAdd();
  };

  const rename = () => {
    const name = deck && window.prompt("Rename deck", deck.name);
    if (deck && name) engine.renameDeck(deck.id, name);
  };

  const remove = () => {
    if (!deck) return;
    if (window.confirm(`Delete "${deck.name}" from this device?`)) {
      void engine.deleteDeck(deck.id);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-11 min-w-0 items-center gap-1.5 rounded-full px-2 text-xl font-semibold tracking-tight outline-none">
        <span className="truncate">{deck?.name ?? "Decks"}</span>
        <ChevronDown className="size-5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 rounded-2xl p-2">
        {decks.map(({ id, name, count }) => (
          <DropdownMenuItem
            key={id}
            className={ITEM_CLASS}
            onSelect={() => id !== deck?.id && engine.present(id)}
          >
            <Check className={cn("size-5", id !== deck?.id && "opacity-0")} />
            <span className="truncate">{name}</span>
            <span className="ml-auto text-muted-foreground tabular-nums">
              {count}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem className={ITEM_CLASS} onSelect={create}>
          <Plus className="size-5" /> New deck
        </DropdownMenuItem>
        {deck && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={ITEM_CLASS}
              onSelect={() => engine.resetPlayed()}
            >
              <RotateCcw className="size-5" /> Mark all as not shown
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM_CLASS} onSelect={rename}>
              <Pencil className="size-5" /> Rename deck
            </DropdownMenuItem>
            <DropdownMenuItem
              className={ITEM_CLASS}
              variant="destructive"
              onSelect={remove}
            >
              <Trash2 className="size-5" /> Delete deck
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="px-3 text-muted-foreground">
              Order
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => onSortChange(value as Sort)}
            >
              <DropdownMenuRadioItem
                value="label"
                className="min-h-11 text-base"
              >
                A to Z
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                value="added"
                className="min-h-11 text-base"
              >
                As added
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
