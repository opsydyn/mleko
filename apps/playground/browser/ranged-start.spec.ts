import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";

// One of Mleko's own servers, made here for the test, holding one long track. It answers
// a Range as infra/server does, and lets a page on another origin read which part it sent.
const server = "http://mleko.test";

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
  "access-control-allow-headers": "range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
};
const json = (body: object) => ({
  status: 200,
  contentType: "application/json",
  headers: cors,
  body: JSON.stringify(body),
});

/** Serves the track, and notes each range its audio was asked for by. */
async function serve(page: Page, ranges: Array<string | undefined>) {
  await page.route(`${server}/**`, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (pathname === "/") return route.fulfill(json({ mleko: { id: "test", name: "mleko test" } }));
    if (pathname === "/tracks/long")
      return route.fulfill(
        json({
          title: "Long Tone",
          media: "sha256-test",
          contentType: "audio/mpeg",
          bytes: track.length,
        }),
      );
    if (pathname !== "/tracks/long/audio")
      return route.fulfill({ status: 404, headers: cors, body: "Not found" });
    const range = request.headers()["range"];
    ranges.push(range);
    const [, first = "0", last = ""] = /^bytes=(\d+)-(\d*)$/.exec(range ?? "") ?? [];
    const from = Number(first);
    const to = last === "" ? track.length - 1 : Math.min(Number(last), track.length - 1);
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

const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [mark.name.slice("mleko:".length), (mark as PerformanceMark).detail]),
    ),
  );

test("starts a track from Mleko's own server on its first bytes, and fetches the rest behind it", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  await serve(page, ranges);
  await page.goto("/");
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill("mleko.test");
  await page.getByLabel("Library username").fill("listener");
  await page.getByLabel("Library username").press("Enter");
  const library = page.getByRole("group", { name: "Music library" });
  await expect(library.getByRole("status")).toContainText("mleko test");

  await page.getByLabel("Search the library").fill("long");
  await page.getByLabel("Search the library").press("Enter");
  await library.getByRole("button", { name: "Long Tone" }).click();

  // The deck is ready on the head alone: a mebibyte and a half of a file three times that.
  await expect.poll(async () => (await marks(page))["ready"]).toBeDefined();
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
