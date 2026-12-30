import { readFile } from "node:fs/promises";

import {
  type Browser,
  devices,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { zipSync } from "fflate";

const PHONE = devices["iPhone 15"];
const PICTURES = 100;
const ANIMALS =
  "Ant,Bear,Beaver,Camel,Cat,Dog,Eagle,Elephant,Fox,Giraffe,Lion,Octopus,Polar bear,Tiger,Toucan,Turtle,Zebra".split(
    ",",
  );

test("a phone runs a 100 picture game on the screen", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addPictures(screen, phone);

  await expect(phone.getByTestId("connection")).toHaveText("Connected", {
    timeout: 30_000,
  });
  await phone.locator("[data-item]", { hasText: "animal 042" }).click();
  await expect(phone.getByTestId("delivery")).toHaveText("On screen");
  await expect(screen.getByTestId("stage").locator("img").last()).toBeVisible();
  await expect(screen.locator("body")).not.toContainText("animal");
  expect(await screen.title()).not.toContain("animal");

  await phone.getByRole("button", { name: "Hide from screen" }).click();
  await expect(screen.getByTestId("blank")).toHaveCSS("opacity", "1");
  await phone.getByRole("button", { name: "Show again" }).click();
  await expect(screen.getByTestId("blank")).toHaveCSS("opacity", "0");
});

test("the screen survives a reload and the phone catches up", async ({
  browser,
}) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, "# Animals\nElephant\nOctopus\n# Cities\nLisbon");
  await tile(phone, "Octopus").click();
  await expect(screen.getByTestId("stage")).toHaveText("Octopus");

  await phone.context().setOffline(true);
  await screen.reload();
  await expect(screen.getByTestId("stage")).toHaveText("Octopus");
  await phone.context().setOffline(false);

  await expect(phone.getByTestId("connection")).toHaveText("Connected", {
    timeout: 40_000,
  });
  await tile(phone, "Lisbon").click();
  await expect(screen.getByTestId("stage")).toHaveText("Lisbon");
});

test("the screen's address opens the remote for everyone else", async ({
  browser,
}) => {
  const { screen, phone } = await pair(browser);
  const address = new URL(screen.url()).pathname;
  expect(address).toMatch(/^\/[A-Z2-9]{6}$/);

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(address);
  await expect(friend.getByTestId("connection")).toHaveText("Connected");
  await addWords(friend, "Elephant");
  await expect(tile(phone, "Elephant")).toBeVisible();

  await screen.reload();
  await expect(screen.getByTestId("room-code")).toHaveText(address.slice(1));
  await screen.mouse.move(200, 200);
  await screen.mouse.move(300, 300);
  await screen.getByRole("button", { name: "New room" }).click();
  await expect(screen.getByTestId("room-code")).not.toHaveText(
    address.slice(1),
  );
});

test("the screen moves to another device and the laptop closes", async ({
  browser,
}) => {
  const { screen: laptop, phone } = await pair(browser);
  const code = await laptop.getByTestId("room-code").innerText();
  await laptop.getByRole("button", { name: "Add content" }).click();
  await laptop.getByRole("textbox", { name: "Words" }).fill("Tiger\nLion");
  await laptop.getByRole("button", { name: "Add words" }).click();
  await tile(phone, "Tiger").click();
  await expect(laptop.getByTestId("stage")).toHaveText("Tiger");

  const tv = await (await browser.newContext()).newPage();
  await tv.goto("/screen");
  await tv.getByRole("button", { name: /Continue a room/ }).click();
  await tv.getByRole("textbox", { name: "Screen code" }).fill(code);
  await expect(tv.getByTestId("stage")).toHaveText("Tiger");
  await expect(phone.getByTestId("connection")).toHaveText("2 screens");

  await laptop.context().close();
  await expect(phone.getByTestId("connection")).toHaveText("Connected");
  await tile(phone, "Lion").click();
  await expect(tv.getByTestId("stage")).toHaveText("Lion");
  await expect(phone.getByTestId("delivery")).toHaveText("On screen");

  await tv.context().close();
  const later = await (await browser.newContext()).newPage();
  await later.goto(`/screen/${code}`);
  await expect(later.getByTestId("stage")).toHaveText("Lion");
});

test("the phone survives a reload and keeps its deck", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, "Elephant\nOctopus");
  await phone.reload();
  await tile(phone, "Elephant").click();
  await expect(screen.getByTestId("stage")).toHaveText("Elephant");
});

test("long lists are quick to narrow down", async ({ browser }) => {
  const { phone } = await pair(browser);
  const words = Array.from(
    { length: 104 },
    (_, index) =>
      `${String.fromCharCode(65 + (index % 26))}word ${Math.floor(index / 26)}`,
  );
  await addWords(phone, words.join("\n"));

  await phone.getByRole("button", { name: "Keyboard" }).click();
  const rail = (await phone.getByTestId("letter-rail").boundingBox())!;
  await phone.mouse.click(rail.x + rail.width / 2, rail.y + rail.height - 4);
  await expect(tile(phone, "Zword 0")).toBeInViewport();

  await phone.getByRole("button", { name: "Keyboard" }).click();
  await key(phone, "Q");
  await expect(phone.locator("[data-item]").first()).toHaveText("Qword 0");
});

test("a host finds names by typing and keeps going", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, ANIMALS.join("\n"));

  for (const [letters, name] of [
    ["TI", "Tiger"],
    ["ELE", "Elephant"],
    ["BEA", "Bear"],
    ["POLARB", "Polar bear"],
  ] as const) {
    for (const letter of letters) await key(phone, letter);
    await expect(phone.getByTestId("show-best")).toHaveText(`Show ${name}`);
    await phone.getByTestId("show-best").click();
    await expect(screen.getByTestId("stage")).toHaveText(name);
    await expect(phone.getByTestId("query")).toBeHidden();
  }

  await key(phone, "T");
  await key(phone, "Q");
  await expect(phone.getByTestId("query")).toHaveText("t");
  await phone.getByRole("button", { name: "Erase" }).click();
  await expect(phone.getByTestId("query")).toBeHidden();

  const laptop = await (await browser.newContext()).newPage();
  await laptop.goto(new URL(phone.url()).pathname);
  await expect(laptop.locator("[data-item]")).toHaveCount(ANIMALS.length);
  await laptop.keyboard.type("ze");
  await laptop.keyboard.press("Enter");
  await expect(screen.getByTestId("stage")).toHaveText("Zebra");
  await laptop.keyboard.type("lio");
  await laptop.keyboard.press("Enter");
  await expect(screen.getByTestId("stage")).toHaveText("Lion");
});

test("the deck can be edited on the screen itself", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, "Tiger\nLion\nFox");
  await screen.getByRole("button", { name: "Edit deck" }).click();
  await tile(screen, "Lion").click();
  await screen.getByRole("textbox", { name: "Name" }).fill("Big bfcat");
  await screen.getByRole("textbox", { name: "Name" }).press("Enter");
  await expect(tile(phone, "Big bfcat")).toBeVisible();
  await screen.keyboard.press("Escape");
  await expect(screen.getByRole("dialog")).toBeHidden();

  await tile(screen, "Fox").click();
  await screen.getByRole("button", { name: "Remove" }).click();
  await expect(phone.locator("[data-item]")).toHaveCount(2);
  await expect(screen.getByRole("dialog")).toBeHidden();

  await screen.keyboard.type("b");
  await expect(screen.locator("[data-item]")).toHaveCount(1);
  await screen.keyboard.press("Escape");
  await expect(screen.locator("[data-item]")).toHaveCount(2);

  await tile(phone, "Tiger").click();
  await expect(screen.getByRole("button", { name: "Done" })).toBeHidden();
  await expect(screen.getByTestId("stage")).toHaveText("Tiger");
  await expect(screen.getByTestId("blank")).toHaveCSS("opacity", "0");
  await expect(screen.locator("body")).not.toContainText("bfcat");
});

test("the editor works from the keyboard", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, "Ant\nBear\nCat\nDog\nEagle");
  await screen.getByRole("button", { name: "Edit deck" }).click();
  await expect(screen.locator("[data-item]")).toHaveCount(5);
  const items = phone.locator("[data-item]");
  const selected = screen.locator("[data-selected=true]");

  await screen.keyboard.press("ArrowRight");
  await screen.keyboard.press("ArrowRight");
  await expect(selected).toHaveText(["Bear"]);
  await screen.keyboard.press("Backspace");
  await expect(items).toHaveText(["Ant", "Cat", "Dog", "Eagle"]);
  await expect(selected).toHaveText(["Cat"]);
  await screen.keyboard.press("ControlOrMeta+z");
  await expect(items).toHaveText(["Ant", "Bear", "Cat", "Dog", "Eagle"]);

  await screen.keyboard.press("Shift+ArrowRight");
  await expect(selected).toHaveText(["Cat", "Dog"]);
  await screen.keyboard.press("Delete");
  await expect(items).toHaveText(["Ant", "Bear", "Eagle"]);
  await screen.getByRole("button", { name: "Undo" }).click();
  await expect(items).toHaveCount(5);

  await tile(screen, "Ant").click();
  await screen.keyboard.press("ArrowRight");
  await expect(screen.getByRole("dialog")).toContainText("Bear");
  await screen.keyboard.press("F2");
  await screen.keyboard.type("Panda");
  await screen.keyboard.press("Enter");
  await expect(tile(phone, "Panda")).toBeVisible();
  await screen.keyboard.press("Escape");
  await expect(screen.getByRole("dialog")).toBeHidden();

  await screen.keyboard.type("ea");
  await screen.keyboard.press("Backspace");
  await screen.keyboard.press("Backspace");
  await screen.keyboard.press("Backspace");
  await expect(items).toHaveCount(5);
  await screen.keyboard.press("Escape");
  await expect(screen.getByRole("button", { name: "Done" })).toBeHidden();
});

test("a copied picture can be pasted and named", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await pastePicture(screen, "red");
  await screen.getByRole("textbox", { name: "Picture name" }).fill("Tiger");
  await pastePicture(screen, "blue");
  await expect(tile(phone, "Tiger")).toBeVisible();
  await screen.getByRole("textbox", { name: "Picture name" }).fill("Lion");
  await screen.keyboard.press("Enter");
  await expect(tile(phone, "Lion")).toBeVisible();
  await expect(phone.locator("[data-item]")).toHaveCount(2);

  await phone.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await phone.evaluate(async () => {
    const canvas = new OffscreenCanvas(300, 300);
    canvas.getContext("2d")!.fillRect(0, 0, 300, 300);
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": await canvas.convertToBlob() }),
    ]);
  });
  await phone.getByRole("button", { name: "Add", exact: true }).click();
  await phone.getByRole("button", { name: "Paste" }).click();
  await phone.getByRole("textbox", { name: "Picture name" }).fill("Fox");
  await phone.getByRole("button", { name: "Save" }).click();
  await screen.getByRole("button", { name: "Edit deck" }).click();
  await expect(tile(screen, "Fox")).toBeVisible();
  await pastePicture(screen, "green");
  await screen.getByRole("button", { name: "Save" }).click();
  await expect(tile(phone, "Picture 4")).toBeVisible();
  await expect(phone.locator("[data-item]")).toHaveCount(4);
});

test("the command menu runs the show from a computer", async ({ browser }) => {
  const { screen, phone } = await pair(browser);
  await addWords(phone, ANIMALS.join("\n"));
  const laptop = await (await browser.newContext()).newPage();
  await laptop.goto(new URL(phone.url()).pathname);
  await expect(laptop.locator("[data-item]")).toHaveCount(ANIMALS.length);

  await laptop.keyboard.press("ControlOrMeta+k");
  await laptop.keyboard.type("gir");
  await laptop.keyboard.press("Enter");
  await expect(screen.getByTestId("stage")).toHaveText("Giraffe");
  await expect(laptop.getByRole("dialog")).toBeHidden();

  await laptop.keyboard.press("ControlOrMeta+k");
  await laptop.keyboard.type("black");
  await laptop.keyboard.press("Enter");
  await expect(screen.getByTestId("blank")).toHaveCSS("opacity", "1");

  await laptop.keyboard.press("ControlOrMeta+k");
  await laptop.keyboard.type("new deck");
  await laptop.keyboard.press("Enter");
  await laptop.getByRole("textbox", { name: "Deck name" }).fill("Cities");
  await laptop.keyboard.press("Enter");
  await expect(laptop.getByRole("dialog")).toContainText("Add content");
  await expect(phone.getByRole("button", { name: "Cities" })).toBeVisible();

  await screen.keyboard.press("ControlOrMeta+k");
  await expect(screen.getByRole("dialog")).toBeVisible();
  await expect(screen.locator("body")).not.toContainText("Tiger");
  await screen.keyboard.type("add");
  await screen.keyboard.press("Enter");
  await expect(screen.getByRole("textbox", { name: "Words" })).toBeVisible();
});

test("content added on the screen reaches the phone and back", async ({
  browser,
}) => {
  const { screen, phone } = await pair(browser);
  await screen.getByRole("button", { name: "Add content" }).click();
  await screen.getByRole("textbox", { name: "Words" }).fill("# Pets\nbuffalo");
  await screen.getByRole("textbox", { name: "Words" }).press("End");
  await screen.keyboard.type(" fbi.");
  await screen.keyboard.press("Enter");
  await screen.keyboard.type("Cat");
  await screen.getByRole("button", { name: "Add words" }).click();
  await expect(tile(phone, "buffalo fbi.")).toBeVisible();
  await tile(phone, "Cat").click();
  await expect(screen.getByTestId("stage")).toHaveText("Cat");

  await screen.evaluate(async () => {
    const canvas = new OffscreenCanvas(400, 300);
    canvas.getContext("2d")!.fillRect(0, 0, 400, 300);
    const data = new DataTransfer();
    const blob = await canvas.convertToBlob({ type: "image/png" });
    data.items.add(new File([blob], "secret_dog.png", { type: "image/png" }));
    document.body.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  });
  await tile(phone, "secret dog").click();
  await expect(screen.getByTestId("stage").locator("img").last()).toBeVisible();
  await expect(screen.locator("body")).not.toContainText("secret");

  const editor = await screen.context().newPage();
  await editor.goto(new URL(phone.url()).pathname);
  await expect(editor.locator("[data-item]")).toHaveCount(3);
  await addWords(editor, "Parrot");
  await expect(tile(phone, "Parrot")).toBeVisible();
});

test("a backup brings a deck back in another room", async ({ browser }) => {
  const { phone } = await pair(browser);
  await addWords(phone, "# Pets\nZebra\nAnt");
  await pastePicture(phone, "tomato");
  await phone
    .getByRole("textbox", { name: "Picture name" })
    .fill("AC/DC: live?");
  await phone.getByRole("button", { name: "Save" }).click();
  await expect(phone.locator("[data-item]")).toHaveCount(3);

  const download = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "My deck" }).click();
  await phone.getByRole("menuitem", { name: "Back up this deck" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^My deck backup \d{4}-\d\d-\d\d\.zip$/,
  );

  const other = await pair(browser);
  await addWords(other.phone, "Keep me");
  const chooser = other.phone.waitForEvent("filechooser");
  await other.phone.getByRole("button", { name: "My deck" }).click();
  await other.phone.getByRole("menuitem", { name: "Restore a backup" }).click();
  await (
    await chooser
  ).setFiles({
    name: file.suggestedFilename(),
    mimeType: "application/zip",
    buffer: await readFile(await file.path()),
  });
  await expect(other.phone.locator("[data-item]")).toHaveCount(3);
  await expect(
    other.phone.getByRole("button", { name: "My deck (restored)" }),
  ).toBeVisible();
  await expect(other.phone.getByRole("button", { name: "Pets" })).toBeVisible();
  await tile(other.phone, "AC/DC: live?").click();
  await expect(
    other.screen.getByTestId("stage").locator("img").last(),
  ).toBeVisible();
  await expect(other.screen.locator("body")).not.toContainText("AC/DC");

  await other.phone.getByRole("button", { name: "My deck (restored)" }).click();
  await other.phone.getByRole("menuitem", { name: /^My deck 1$/ }).click();
  await expect(tile(other.phone, "Keep me")).toBeVisible();
});

async function pastePicture(page: Page, color: string): Promise<void> {
  await page.evaluate(async (fill) => {
    const canvas = new OffscreenCanvas(400, 300);
    const context = canvas.getContext("2d")!;
    context.fillStyle = fill;
    context.fillRect(0, 0, 400, 300);
    const data = new DataTransfer();
    const blob = await canvas.convertToBlob({ type: "image/png" });
    data.items.add(new File([blob], "image.png", { type: "image/png" }));
    (document.activeElement ?? document.body).dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  }, color);
  await expect(page.getByRole("textbox", { name: "Picture name" })).toHaveValue(
    "",
  );
}

async function pair(browser: Browser) {
  const screenContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });
  const phoneContext = await browser.newContext(PHONE);
  const screen = await screenContext.newPage();
  await screen.goto("/screen");
  const code = await screen.getByTestId("room-code").innerText();
  const phone = await phoneContext.newPage();
  await phone.goto("/remote");
  await phone.getByRole("textbox", { name: "Screen code" }).fill(code);
  await expect(phone.getByTestId("connection")).toHaveText("Connected");
  return { screen, phone };
}

async function addPictures(source: Page, phone: Page): Promise<void> {
  const encoded = await source.evaluate(async (count) => {
    const canvas = new OffscreenCanvas(1600, 1000);
    const context = canvas.getContext("2d")!;
    const pictures: number[][] = [];
    for (let index = 0; index < count; index += 1) {
      context.fillStyle = `hsl(${index * 3.6} 70% 50%)`;
      context.fillRect(0, 0, 1600, 1000);
      context.fillStyle = "white";
      context.font = "bold 400px sans-serif";
      context.fillText(String(index), 400, 640);
      const blob = await canvas.convertToBlob({ type: "image/jpeg" });
      pictures.push([...new Uint8Array(await blob.arrayBuffer())]);
    }
    return pictures;
  }, PICTURES);
  const files = Object.fromEntries(
    encoded.map((bytes, index) => [
      `Game/${index % 2 ? "Land" : "Sea"}/animal_${String(index).padStart(3, "0")}.jpg`,
      Uint8Array.from(bytes),
    ]),
  );
  await phone.getByRole("button", { name: "Add content" }).click();
  await phone
    .getByLabel("ZIP or files")
    .last()
    .setInputFiles({
      name: "game.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(zipSync(files, { level: 0 })),
    });
  await expect(phone.locator("[data-item]")).toHaveCount(PICTURES, {
    timeout: 30_000,
  });
}

async function addWords(phone: Page, words: string): Promise<void> {
  await phone.getByRole("button", { name: /^Add/ }).first().click();
  await phone.getByRole("textbox", { name: "Words" }).fill(words);
  await phone.getByRole("button", { name: "Add words" }).click();
  await expect(phone.getByRole("dialog")).toBeHidden();
  await expect(phone.locator("[data-item]").first()).toBeVisible();
}

function tile(phone: Page, label: string) {
  return phone.locator("[data-item]", { hasText: label });
}

async function key(phone: Page, letter: string): Promise<void> {
  await phone
    .getByTestId("type-pad")
    .getByRole("button", { name: letter, exact: true })
    .click();
}
