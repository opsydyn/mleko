import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { test, expect } from "@playwright/test";

const tone = new URL("./fixtures/left-tone.mp3", import.meta.url).pathname;

// A cover made here for the test: a plain two-colour square, no record's artwork.
function cover() {
  const png = new PNG({ width: 32, height: 32 });
  for (let at = 0; at < 32 * 32; at++)
    png.data.set(at % 32 < 16 ? [20, 30, 90, 255] : [240, 180, 40, 255], at * 4);
  return PNG.sync.write(png);
}
const ascii = (text: string) => Buffer.from(text, "latin1");
const sized = (length: number) => {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(length);
  return size;
};
const frame = (id: string, data: Buffer) =>
  Buffer.concat([ascii(id), sized(data.length), Buffer.alloc(2), data]);
const text = (id: string, value: string) =>
  frame(id, Buffer.concat([Buffer.from([0]), ascii(value)]));
// The tone, with the tag it came with replaced by one that names it and pictures it.
function tagged() {
  const audio = readFileSync(tone);
  // The fixture's own tag: ten bytes of header, then as many as the header says.
  const own = 10 + ((audio[6]! << 21) | (audio[7]! << 14) | (audio[8]! << 7) | audio[9]!);
  const frames = Buffer.concat([
    text("TIT2", "Night Signal"),
    text("TPE1", "Kestrel"),
    text("TCON", "(18)"),
    frame(
      "APIC",
      Buffer.concat([Buffer.from([0]), ascii("image/png\0"), Buffer.from([3, 0]), cover()]),
    ),
  ]);
  const length = frames.length;
  const header = Buffer.from([
    ...ascii("ID3"),
    3,
    0,
    0,
    (length >> 21) & 0x7f,
    (length >> 14) & 0x7f,
    (length >> 7) & 0x7f,
    length & 0x7f,
  ]);
  return {
    name: "night-signal.mp3",
    mimeType: "audio/mpeg",
    buffer: Buffer.concat([header, frames, audio.subarray(own)]),
  };
}

test("shows a tagged track's picture and title, and an untagged track's genre face", async ({
  page,
}) => {
  await page.goto("/");
  const sleeve = page.locator(".player-sleeve [data-layout]");
  await expect(sleeve).toHaveAttribute("data-state", "Empty");
  await page.getByLabel("MP3 audio").setInputFiles(tagged());
  await expect(page.getByRole("status")).toContainText("night-signal.mp3 ready");
  // The Player: the tag's picture, drawn, with the tag's title and artist beside it.
  await expect(sleeve).toHaveAttribute("data-face", "Art");
  await expect(sleeve).toHaveAttribute("data-art", "Drawn");
  await expect(sleeve).toHaveAccessibleName(/Night Signal/);
  await expect(page.locator(".player-title")).toHaveText("Night Signal");
  await expect(page.locator(".player-sub")).toContainText("Kestrel");
  const picture = await sleeve.locator("img").getAttribute("src");
  expect(picture).toMatch(/^blob:/);
  expect(await sleeve.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(
    32,
  );

  // The desk: deck A carries the same sleeve, deck B an untagged track's genre face.
  await page.getByRole("button", { name: "DJ", exact: true }).click();
  const desk = page.locator("#dj-desk");
  const decks = desk.locator(".dj-sleeve [data-layout]");
  await expect(decks.first()).toHaveAttribute("data-face", "Art");
  await expect(desk.locator(".dj-track-name").first()).toHaveText("Night Signal");
  await expect(desk.locator(".dj-filename").first()).toHaveText("Kestrel");
  await expect(decks.last()).toHaveAttribute("data-state", "Empty");
  await desk.getByLabel("Load track for deck B").setInputFiles(tone);
  await expect(decks.last()).toHaveAttribute("data-state", "Tagged");
  await expect(decks.last()).toHaveAttribute("data-face", "Genre");
  await expect(decks.last()).toHaveAttribute("data-family", "Unknown");
  await expect(desk.locator(".dj-track-name").last()).toHaveText("left-tone");

  // A new track on deck A takes the old one's picture with it: its address stops working.
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await page.getByLabel("MP3 audio").setInputFiles(tone);
  await expect(sleeve).toHaveAttribute("data-face", "Genre");
  await expect(page.locator(".player-title")).toHaveText("left-tone");
  const kept = await page.evaluate(
    (address) =>
      fetch(address).then(
        () => true,
        () => false,
      ),
    picture!,
  );
  expect(kept).toBe(false);
});
