import { afterEach, expect, it } from "vitest";

import { Hub, memoryStore, settle } from "../test/fakes";
import { DISPLAY_DECK_TTL_MS, Engine } from "./engine";
import type { Item, Role, Store } from "./types";

const PICTURE: Item = { id: "cat", kind: "text", label: "cat" };
const running: Engine[] = [];

afterEach(() => running.splice(0).forEach((engine) => engine.stop()));

it("shows a deck in a new room after it was deleted in a busier one", async () => {
  const phone = memoryStore();
  const laptop = memoryStore();
  const deckId = await share(phone, laptop, "OLDAAA");

  const hub = new Hub();
  const presenter = await open(hub, "laptop", "display", laptop, "NEWAAA");
  presenter.present(deckId);
  const deleter = await open(hub, "phone", "remote", phone, "NEWAAA");
  await settle();

  expect(presenter.getSnapshot().deck?.id).toBe(deckId);
  expect(deleter.getSnapshot().deck?.items).toEqual(
    presenter.getSnapshot().deck?.items,
  );

  deleter.stop();
  const reopened = await open(hub, "phone", "remote", phone, "NEWAAA");
  await settle();
  expect(reopened.getSnapshot().deck?.id).toBe(deckId);
  expect(presenter.getSnapshot().deck?.id).toBe(deckId);
});

it("lets a phone bring back a deck the screen dropped as stale", async () => {
  const screen = memoryStore();
  const phone = memoryStore();
  const deckId = await share(screen, phone, "OLDAAA", false);
  const stored = (await screen.loadDecks()).find(
    (entry) => "deck" in entry && entry.deck.id === deckId,
  );
  if (!stored || !("deck" in stored)) throw new Error("missing deck");
  stored.usedAt = Date.now() - DISPLAY_DECK_TTL_MS - 1;

  const hub = new Hub();
  const display = await open(hub, "tv", "display", screen, "NEWAAA", true);
  expect(display.getSnapshot().decks).toHaveLength(0);
  const remote = await open(hub, "phone", "remote", phone, "NEWAAA");
  await settle();
  expect(remote.getSnapshot().deck?.id).toBe(deckId);
  expect(display.getSnapshot().deck?.id).toBe(deckId);
});

async function share(
  deleting: Store,
  keeping: Store,
  code: string,
  isDeleted = true,
): Promise<string> {
  const hub = new Hub();
  const keeper = await open(hub, "keeper", "remote", keeping, code);
  const deleter = await open(hub, "deleter", "remote", deleting, code);
  await keeper.addItems([PICTURE], new Map());
  await settle();
  const deckId = keeper.getSnapshot().deck!.id;
  for (let turn = 0; turn < 30; turn += 1) keeper.setBlank(turn % 2 === 0);
  await settle();
  keeper.stop();
  if (isDeleted) await deleter.deleteDeck(deckId);
  deleter.stop();
  return deckId;
}

async function open(
  hub: Hub,
  id: string,
  role: Role,
  store: Store,
  code: string,
  isExclusive = false,
): Promise<Engine> {
  const engine = new Engine({
    code,
    role,
    deviceId: id,
    links: [hub.link(id)],
    store: { ...store, prepare: (restore) => restore(isExclusive) },
  });
  running.push(engine);
  await engine.start();
  await settle();
  return engine;
}
