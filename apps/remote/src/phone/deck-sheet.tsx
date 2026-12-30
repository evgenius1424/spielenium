import { useState } from "react";

import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";

import type { Engine } from "../core/engine";
import type { Deck } from "../core/types";
import { Sheet } from "../shared/sheet";

export type DeckTask = "create" | "rename" | "delete";

const COPY: Record<DeckTask, { title: string; text: string; submit: string }> =
  {
    create: {
      title: "New deck",
      text: "Give it a name, then add content.",
      submit: "Create deck",
    },
    rename: {
      title: "Rename deck",
      text: "The new name appears on every remote.",
      submit: "Save name",
    },
    delete: {
      title: "Delete deck",
      text: "It is removed from this device and can't be brought back here.",
      submit: "Delete deck",
    },
  };

export function DeckSheet({
  engine,
  deck,
  task,
  onClose,
  onCreated,
}: {
  engine: Engine;
  deck: Deck | null;
  task: DeckTask | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [shown, setShown] = useState<DeckTask>("create");
  if (task && task !== shown) setShown(task);
  const { title, text, submit } = COPY[shown];
  const isDelete = shown === "delete";

  const finish = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(
      new FormData(event.currentTarget).get("name") ?? "",
    ).trim();
    if (!isDelete && !name) return;
    onClose();
    if (shown === "create") {
      engine.createDeck(name);
      onCreated();
    } else if (deck && shown === "rename") engine.renameDeck(deck.id, name);
    else if (deck) void engine.deleteDeck(deck.id);
  };

  return (
    <Sheet
      open={task !== null}
      onOpenChange={(open) => !open && onClose()}
      title={isDelete && deck ? `Delete “${deck.name}”?` : title}
      description={text}
    >
      <form onSubmit={finish}>
        {!isDelete && (
          <Input
            name="name"
            aria-label="Deck name"
            autoFocus
            autoComplete="off"
            defaultValue={shown === "rename" ? deck?.name : ""}
            placeholder="Game night"
            className="mb-4 h-14 rounded-2xl px-4 text-lg md:text-lg"
          />
        )}
        <Button
          type="submit"
          variant={isDelete ? "destructive" : "default"}
          className="h-14 w-full rounded-2xl text-lg"
        >
          {submit}
        </Button>
      </form>
    </Sheet>
  );
}
