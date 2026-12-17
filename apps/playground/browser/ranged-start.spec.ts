import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";

// One of Mleko's own servers, made here for the test, holding one long track. It answers
// a Range as infra/server does, and lets a page on another origin read which part it sent.
const server = "http://mleko.test";
// A key this stand-in server knows, as its owner would have given a listener.
const key = "mleko_fixture";

// A long MP3, made of the short tone's frames many times over: each frame decodes alone.
const tone = new Uint8Array(
  readFileSync(fileURLToPath(new URL("./fixtures/left-tone.mp3", import.meta.url))),
);
const tag = tone[0] === 0x49 && tone[1] === 0x44 && tone[2] === 0x33;
const tagLength = tag ? 10 + ((tone[6]! << 21) | (tone[7]! << 14) | (tone[8]! << 7) | tone[9]!) : 0;
const frames = tone.subarray(tagLength);
const track = new Uint8Array(frames.length * 200);
for (let copy = 0; copy < 200; copy++) track.set(frames, copy * frames.length);

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
};
const json = (body: object) => ({
  status: 200,
  contentType: "application/json",
  headers: cors,
  body: JSON.stringify(body),
});

/**
 * Serves the track, and notes each range its audio was asked for by. With `headOnly`, the
 * rest of the track is never sent, as from a server that went away.
 */
async function serve(
  page: Page,
  ranges: Array<string | undefined>,
  headOnly = false,
  // Sends the audio at a link's pace, where given: its round trip, then its bytes at its rate.
  link?: { readonly latency: number; readonly bytesPerSecond: number },
) {
  await page.route(`${server}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    // As the server's door does: nothing is answered without the listener's key.
    if (request.headers()["authorization"] !== `Bearer ${key}`)
      return route.fulfill({ ...json({ mleko: { asks: "key" } }), status: 401 });
    if (pathname === "/") return route.fulfill(json({ mleko: { id: "test", name: "mleko test" } }));
    const summary = {
      title: "Long Tone",
      media: "sha256-test",
      contentType: "audio/mpeg",
      bytes: track.length,
    };
    if (pathname === "/tracks")
      return route.fulfill(json({ entries: [{ id: "long", ...summary }], cursor: null }));
    if (pathname === "/tracks/long") return route.fulfill(json(summary));
    if (pathname !== "/tracks/long/audio")
      return route.fulfill({ status: 404, headers: cors, body: "Not found" });
    const range = request.headers()["range"];
    ranges.push(range);
    if (headOnly && range !== "bytes=0-1572863")
      return route.fulfill({ status: 503, headers: cors, body: "Gone" });
    const [, first = "0", last = ""] = /^bytes=(\d+)-(\d*)$/.exec(range ?? "") ?? [];
    const from = Number(first);
    const to = last === "" ? track.length - 1 : Math.min(Number(last), track.length - 1);
    if (link)
      await new Promise((sent) =>
        setTimeout(sent, link.latency + ((to + 1 - from) / link.bytesPerSecond) * 1000),
      );
    return route.fulfill({
      status: range === undefined ? 200 : 206,
      contentType: "audio/mpeg",
      headers: {
        ...cors,
        ...(range === undefined ? {} : { "content-range": `bytes ${from}-${to}/${track.length}` }),
      },
      body: Buffer.from(track.subarray(from, to + 1)),
    });
  });
}

/** When each milestone was marked, in milliseconds from the page's start. */
const times = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [mark.name.slice("mleko:".length), mark.startTime]),
    ),
  );

const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [mark.name.slice("mleko:".length), (mark as PerformanceMark).detail]),
    ),
  );

/** Connects to the server and puts its one track on the deck. */
async function loadLongTone(page: Page) {
  await page.goto("/?library");
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill("mleko.test");
  await page.getByLabel("Library password or key").fill(key);
  await page.getByLabel("Library password or key").press("Enter");
  const library = page.getByRole("group", { name: "Music library" });
  await expect(library.getByRole("status")).toContainText("mleko test");
  await page.getByLabel("Search the library").fill("long");
  await page.getByLabel("Search the library").press("Enter");
  await library.getByRole("row", { name: /^Long Tone/ }).dblclick();
  await expect.poll(async () => (await marks(page))["ready"]).toBeDefined();
  // The library stays open over the deck's display until it is closed.
  await page.getByRole("button", { name: "Close the library" }).click();
}

test("starts a track from Mleko's own server on its first bytes, and fetches the rest behind it", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  await serve(page, ranges);
  await loadLongTone(page);

  // The deck is ready on the head alone: a mebibyte and a half of a file three times that.
  const early = await marks(page);
  expect(early["decode started"]).toEqual({ bytes: 1536 * 1024, of: track.length });
  expect(early["decoded"]).toMatchObject({ opening: 1 });
  const opening = (early["decoded"] as { seconds: number }).seconds;

  // Behind it, the rest is asked for once, from where the head ended, and the track grows.
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(ranges).toEqual(["bytes=0-1572863", "bytes=1572864-"]);
  const whole = ((await marks(page))["extended"] as { seconds: number }).seconds;
  expect(whole).toBeGreaterThan(opening * 2);
});

// ADR 0032's good link: 20 Mbit/s with 40 ms of round trip. The opening comes in about
// 0.67 s and the whole file in about 2 s, so a deck that waits for the whole is late.
test("is ready on a good link well before the whole track could have come", async ({ page }) => {
  await serve(page, [], false, { latency: 40, bytesPerSecond: 20e6 / 8 });
  await loadLongTone(page);
  const at = await times(page);
  const ready = (at["ready"] ?? Number.NaN) - (at["library asked"] ?? Number.NaN);
  expect(ready).toBeLessThan(1500);
});

test("sounds from its opening, before the rest of it has come", async ({ page }) => {
  await serve(page, [], true);
  await loadLongTone(page);
  await page.getByRole("button", { name: "Music library" }).click();
  const left = page.getByRole("meter", { name: "Left output" });
  await expect(left).toHaveAttribute("aria-valuetext", "silent");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The tone is on the left channel, and only the head of the file ever arrived.
  await expect(left).not.toHaveAttribute("aria-valuetext", "silent");
});

test("keeps the opening on the deck when the rest never comes, and says how much arrived", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  await serve(page, ranges, true);
  await loadLongTone(page);
  // The rest is asked for three times, and then the load is said to have failed.
  await expect(page.locator("#status")).toContainText("only its first", { timeout: 15_000 });
  await expect(page.locator("#status")).toContainText("The library could not send the track");
  expect(ranges).toEqual(["bytes=0-1572863", "bytes=1572864-", "bytes=1572864-", "bytes=1572864-"]);
  // The deck still holds the track, as long as its opening and no longer.
  await expect(page.getByRole("slider", { name: "Track position", exact: true })).toBeVisible();
  expect((await marks(page))["extended"]).toBeUndefined();
});
