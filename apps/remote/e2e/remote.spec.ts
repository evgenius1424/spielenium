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

  const rail = (await phone.getByTestId("letter-rail").boundingBox())!;
  await phone.mouse.click(rail.x + rail.width / 2, rail.y + rail.height - 4);
  await expect(tile(phone, "Zword 0")).toBeInViewport();

  await phone.getByRole("button", { name: "Search" }).click();
  await phone.getByRole("textbox", { name: "Search" }).fill("q");
  await expect(phone.locator("[data-item]").first()).toHaveText("Qword 0");
});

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
  await phone.getByRole("button", { name: "Add content" }).click();
  await phone.getByRole("textbox", { name: "Words" }).fill(words);
  await phone.getByRole("button", { name: "Add words" }).click();
  await expect(phone.getByRole("dialog")).toBeHidden();
  await expect(phone.locator("[data-item]").first()).toBeVisible();
}

function tile(phone: Page, label: string) {
  return phone.locator("[data-item]", { hasText: label });
}
