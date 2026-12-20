import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { encodedFrames } from "../../../packages/audio/src/encoded-frames";

// One of Mleko's own servers, made here for the test, holding one long track. It answers
// a Range as infra/server does, and lets a page on another origin read which part it sent.
const server = "http://mleko.test";
// A key this stand-in server knows, as its owner would have given a listener.
const key = "mleko_fixture";

/** An MP3 fixture, without its tag: its notes frame, and its frames of sound. */
function parts(name: string) {
  const file = new Uint8Array(
    readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))),
  );
  const tagged = file[0] === 0x49 && file[1] === 0x44 && file[2] === 0x33;
  const from = tagged ? 10 + ((file[6]! << 21) | (file[7]! << 14) | (file[8]! << 7) | file[9]!) : 0;
  const { frames } = encodedFrames(file)!;
  return {
    notes: file.slice(from, frames[0]!.from),
    sound: file.slice(frames[0]!.from, frames.at(-1)!.to),
    count: frames.length,
  };
}

/**
 * A long MP3: a fixture's frames of sound many times over, behind its notes frame. Its
 * notes are made to count all of them, as an encoder's would for a file this long. With
 * `noted` false they are left out, and the track has nothing to trim it by.
 */
function longTrack(name: string, copies: number, noted = true) {
  const { notes, sound, count } = parts(name);
  const head = noted ? notes : new Uint8Array(0);
  const track = new Uint8Array(head.length + sound.length * copies);
  track.set(head);
  for (let copy = 0; copy < copies; copy++) track.set(sound, head.length + copy * sound.length);
  if (noted) {
    const at = Math.max(indexOf(track, "Info"), indexOf(track, "Xing"));
    const view = new DataView(track.buffer);
    const flags = view.getUint32(at + 4);
    if (flags & 1) view.setUint32(at + 8, count * copies);
    if (flags & 2) view.setUint32(at + 8 + (flags & 1 ? 4 : 0), track.length);
  }
  return track;
}
const indexOf = (bytes: Uint8Array, word: string) =>
  bytes.findIndex((_, at) =>
    [...word].every((letter, i) => bytes[at + i] === letter.charCodeAt(0)),
  );

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
  "access-control-max-age": "3600",
};
const json = (body: object) => ({
  status: 200,
  contentType: "application/json",
  headers: cors,
  body: JSON.stringify(body),
});

/**
 * Serves `track`, and notes each range its audio was asked for by. With `breakAt`, the
 * first read breaks after that many bytes, and every ask for the rest is refused, as from
 * a server that went away.
 */
async function serve(
  page: Page,
  track: Uint8Array,
  ranges: Array<string | undefined>,
  {
    breakAt,
    link,
  }: {
    readonly breakAt?: number;
    // Sends the audio at a link's pace, where given: its round trip, then its bytes at its rate.
    readonly link?: { readonly latency: number; readonly bytesPerSecond: number };
  } = {},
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
    if (breakAt !== undefined && range !== undefined)
      return route.fulfill({ status: 503, headers: cors, body: "Gone" });
    const [, first = "0", last = ""] = /^bytes=(\d+)-(\d*)$/.exec(range ?? "") ?? [];
    const from = Number(first);
    const to =
      breakAt !== undefined
        ? breakAt - 1
        : last === ""
          ? track.length - 1
          : Math.min(Number(last), track.length - 1);
    if (link)
      await new Promise((sent) =>
        setTimeout(sent, link.latency + ((to + 1 - from) / link.bytesPerSecond) * 1000),
      );
    // A read that breaks is sent as the part it was, of the whole file it should have been.
    const part = range !== undefined || breakAt !== undefined;
    return route.fulfill({
      status: part ? 206 : 200,
      contentType: "audio/mpeg",
      headers: {
        ...cors,
        ...(part ? { "content-range": `bytes ${from}-${to}/${track.length}` } : {}),
      },
      body: Buffer.from(track.subarray(from, to + 1)),
    });
  });
}

/** A long MP3 the Player can stream, at its output's own rate: 90 s of the chain fixture or 120 s of the tone. */
async function streamable(page: Page) {
  await page.goto("/?library");
  const rate = await page.evaluate(() => new AudioContext().sampleRate);
  return rate === 44100 ? longTrack("chain-44100.mp3", 60) : longTrack("left-tone.mp3", 60);
}

/**
 * A long MP3 at another rate than the Player's output, which it streams resampled to the
 * output's (docs/adr/0033-audio-at-the-devices-rate.md): the tone at 48 kHz where the
 * output runs at 44.1 kHz, and the chain fixture at 44.1 kHz where it runs at another.
 */
async function otherRate(page: Page) {
  await page.goto("/?library");
  const rate = await page.evaluate(() => new AudioContext().sampleRate);
  return rate === 44100
    ? { track: longTrack("left-tone.mp3", 60), rate: 48000, output: rate }
    : { track: longTrack("chain-44100.mp3", 60), rate: 44100, output: rate };
}

/**
 * Serves `track` from this machine at a link's pace, as a real server sends it: its round
 * trip, then its bytes a piece at a time at the link's rate. A stand-in answered by the
 * browser itself sends each response whole, which hides when the first of it could play.
 */
async function paced(
  track: Uint8Array,
  link: { readonly latency: number; readonly bytesPerSecond: number },
) {
  const piece = 16 * 1024;
  // The file each ask for the audio named, or null where it named none.
  const asked: Array<string | null> = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://here");
    const { pathname } = url;
    const send = (status: number, body: object) => {
      response.writeHead(status, { ...cors, "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "OPTIONS") return void response.writeHead(204, cors).end();
    if (request.headers.authorization !== `Bearer ${key}`)
      return send(401, { mleko: { asks: "key" } });
    const summary = {
      title: "Long Tone",
      media: "sha256-test",
      contentType: "audio/mpeg",
      bytes: track.length,
    };
    if (pathname === "/") return send(200, { mleko: { id: "test", name: "mleko test" } });
    if (pathname === "/tracks")
      return send(200, { entries: [{ id: "long", ...summary }], cursor: null });
    if (pathname === "/tracks/long") return send(200, summary);
    if (pathname !== "/tracks/long/audio") return send(404, {});
    const media = url.searchParams.get("media");
    asked.push(media);
    // As infra/server does: asked by a file the track has not, it is not found, and asked
    // by the one it has, the address names that file for good.
    if (media !== null && media !== summary.media) return send(404, {});
    setTimeout(() => {
      response.writeHead(200, {
        ...cors,
        "content-type": "audio/mpeg",
        "content-length": String(track.length),
        ...(media === null ? {} : { "cache-control": "private, max-age=31536000, immutable" }),
      });
      const next = (at: number) => {
        if (at >= track.length || response.destroyed) return void response.end();
        response.write(track.subarray(at, at + piece));
        setTimeout(() => next(at + piece), (piece / link.bytesPerSecond) * 1000);
      };
      next(0);
    }, link.latency);
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  return {
    address: `127.0.0.1:${(server.address() as AddressInfo).port}`,
    asked,
    close: () =>
      new Promise<void>((closed) => {
        server.closeAllConnections();
        server.close(() => closed());
      }),
  };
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
/** Connects to the library at `address` and picks the long track, after `beforePick`. */
async function loadLongTone(
  page: Page,
  address = "mleko.test",
  beforePick: () => Promise<void> = async () => {},
) {
  await page.goto("/?library");
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill(address);
  await page.getByLabel("Library password or key").fill(key);
  await page.getByLabel("Library password or key").press("Enter");
  const library = page.getByRole("group", { name: "Music library" });
  await expect(library.getByRole("status")).toContainText("mleko test");
  await beforePick();
  await page.getByLabel("Search the library").fill("long");
  await page.getByLabel("Search the library").press("Enter");
  await library.getByRole("row", { name: /^Long Tone/ }).dblclick();
  await expect.poll(async () => (await marks(page))["ready"]).toBeDefined();
  // The library stays open over the deck's display until it is closed.
  await page.getByRole("button", { name: "Close the library" }).click();
}

test("starts a track from Mleko's own server on its first second, read as it comes in one request", async ({
  page,
}) => {
  const workers: Array<string> = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const ranges: Array<string | undefined> = [];
  const track = await streamable(page);
  await serve(page, track, ranges);
  await loadLongTone(page);

  // The deck is ready on about a second of it, decoded a frame at a time.
  const early = await marks(page);
  expect(early["decode started"]).toMatchObject({ of: track.length, streamed: 1 });
  expect(early["decoded"]).toMatchObject({ opening: 1, streamed: 1 });
  const opening = (early["decoded"] as { seconds: number }).seconds;
  expect(opening).toBeGreaterThanOrEqual(1);
  expect(opening).toBeLessThan(2);

  // Behind it, the same request goes on to the end, and the whole is analysed.
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(ranges).toEqual([undefined]);
  // It was decoded off the page, by a decoding worker (docs/adr/0034-audio-work-off-the-page.md).
  expect(workers.some((url) => url.includes("audio-decode-worker"))).toBe(true);
  // The analysis worker was made for the track, and is gone once it has answered
  // (docs/adr/0034-audio-work-off-the-page.md). An idle worker closes itself when its
  // protocol does, so this holds with or without the page terminating it.
  await expect
    .poll(() => page.workers().filter((worker) => worker.url().includes("track-analysis-worker")))
    .toHaveLength(0);
  const whole = ((await marks(page))["extended"] as { seconds: number }).seconds;
  expect(whole).toBeGreaterThan(80);
  // As long as its file says, from the start.
  await expect(page.getByRole("slider", { name: "Track position", exact: true })).toHaveAttribute(
    "aria-valuetext",
    new RegExp(`of ${Math.floor(whole / 60)}:${String(Math.floor(whole % 60)).padStart(2, "0")}`),
  );
});

// ADR 0032's good link: 20 Mbit/s with 40 ms of round trip. The whole file takes about
// 1.5 s to come over it, sent from a server of its own at the link's pace. The budget is
// the ADR's target for a good link. Measured on 18 December 2026, five runs each, a
// streamed start took 87 to 92 ms, and today's opening-then-whole path 769 to 806 ms.
test("is ready on a good link within 300 ms, on its first second as it streams", async ({
  page,
}) => {
  const server = await paced(await streamable(page), { latency: 40, bytesPerSecond: 20e6 / 8 });
  try {
    await loadLongTone(page, server.address);
    const at = await times(page);
    const ready = (at["ready"] ?? Number.NaN) - (at["library asked"] ?? Number.NaN);
    test.info().annotations.push({ type: "ready (ms)", description: ready.toFixed(0) });
    // Streamed, not readied on an opening, whatever the time.
    expect((await marks(page))["decoded"]).toMatchObject({ streamed: 1 });
    expect(ready).toBeLessThan(300);
  } finally {
    await server.close();
  }
});

test("streams a track at another rate than the output's, resampled as it comes", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  const { track, output } = await otherRate(page);
  await serve(page, track, ranges);
  await loadLongTone(page);

  // Ready on about a second of it, at the output's rate, from frames decoded as they came.
  const early = await marks(page);
  expect(early["decode started"]).toMatchObject({ of: track.length, streamed: 1 });
  expect(early["decoded"]).toMatchObject({ opening: 1, streamed: 1, rate: output });
  const opening = (early["decoded"] as { seconds: number }).seconds;
  expect(opening).toBeGreaterThanOrEqual(1);
  expect(opening).toBeLessThan(2);

  // The rest comes behind it, in the same request, and is as long as its file says.
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(ranges).toEqual([undefined]);
  const whole = ((await marks(page))["extended"] as { seconds: number }).seconds;
  expect(whole).toBeGreaterThan(80);
  await expect(page.getByRole("slider", { name: "Track position", exact: true })).toHaveAttribute(
    "aria-valuetext",
    new RegExp(`of ${Math.floor(whole / 60)}:${String(Math.floor(whole % 60)).padStart(2, "0")}`),
  );
});

// The same good link, for a track the Player resamples as it streams. The resampler runs on
// the page's own thread, so the longest task it holds the page for is recorded too.
test("is ready on a good link within 300 ms, resampled as it streams", async ({ page }) => {
  const { track, rate, output } = await otherRate(page);
  const server = await paced(track, { latency: 40, bytesPerSecond: 20e6 / 8 });
  try {
    await page.addInitScript(() => {
      const held: Array<number> = [];
      Object.assign(window, { longTasks: held });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) held.push(entry.duration);
      }).observe({ type: "longtask", buffered: true });
    });
    await loadLongTone(page, server.address);
    const at = await times(page);
    const ready = (at["ready"] ?? Number.NaN) - (at["library asked"] ?? Number.NaN);
    test.info().annotations.push({ type: "ready (ms)", description: ready.toFixed(0) });
    expect((await marks(page))["decoded"]).toMatchObject({ streamed: 1 });
    expect(ready).toBeLessThan(300);
    // The display says the track is resampled, from the rate its own head gave.
    const kilohertz = (hertz: number) => `${Number((hertz / 1000).toFixed(1))}`;
    await expect(
      page.getByRole("img", {
        name: `Signal path: ${kilohertz(rate)} kHz, MP3, resampled to ${kilohertz(output)} kHz`,
      }),
    ).toBeAttached();
    await expect
      .poll(async () => (await marks(page))["analysed"], { timeout: 30_000 })
      .toBeDefined();
    const after = await times(page);
    const tasks = await page.evaluate(
      () => (window as unknown as { longTasks: Array<number> }).longTasks,
    );
    test.info().annotations.push({
      type: "ready to extended (ms)",
      description: ((after["extended"] ?? 0) - (after["ready"] ?? 0)).toFixed(0),
    });
    test.info().annotations.push({
      type: "longest task (ms)",
      description: Math.max(0, ...tasks).toFixed(0),
    });
  } finally {
    await server.close();
  }
});

// A slow page, drawing its picture, while a resampled track arrives over the good link.
// Chrome favours the picture's frames over other work, so decoding on the page lost: the
// whole track took 94 to 104 s to arrive, barely ahead of playback. Decoded in a worker, it
// takes 2.3 to 2.5 s (docs/adr/0034-audio-work-off-the-page.md, step 3). Chrome's throttle
// slows only the page's own thread, not its workers.
test("a slow page drawing its picture has the whole of a resampled track within 10 s", async ({
  page,
}) => {
  const { track } = await otherRate(page);
  const server = await paced(track, { latency: 40, bytesPerSecond: 20e6 / 8 });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await loadLongTone(page, server.address);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect
      .poll(async () => (await marks(page))["extended"], { timeout: 10_000 })
      .toBeDefined();
    const at = await times(page);
    test.info().annotations.push({
      type: "ready to extended, slowed (ms)",
      description: ((at["extended"] ?? 0) - (at["ready"] ?? 0)).toFixed(0),
    });
    expect(((await marks(page))["extended"] as { seconds: number }).seconds).toBeGreaterThan(80);
  } finally {
    await server.close();
  }
});

// Where no decoding worker can start, the track is decoded on the page, as it was before
// the worker, and still streams (docs/adr/0034-audio-work-off-the-page.md).
test("streams a track decoded on the page where no decoding worker can start", async ({ page }) => {
  await page.route(/audio-decode-worker/, (route) => route.abort());
  const track = await streamable(page);
  await serve(page, track, []);
  await loadLongTone(page);
  expect((await marks(page))["decoded"]).toMatchObject({ opening: 1, streamed: 1 });
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(((await marks(page))["extended"] as { seconds: number }).seconds).toBeGreaterThan(80);
});

// The decoder kept ready may die while it waits. It is found gone when a track is picked,
// and another is made in its place (docs/adr/0034-audio-work-off-the-page.md).
test("streams a track by a new decoder where the one kept ready has died", async ({ page }) => {
  const workers: Array<string> = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const track = await streamable(page);
  await serve(page, track, []);
  await loadLongTone(page, "mleko.test", async () => {
    const decoders = () =>
      page.workers().filter((worker) => worker.url().includes("audio-decode-worker"));
    await expect.poll(decoders).toHaveLength(1);
    // Long enough that it has answered, and waits: then it closes, as a crashed one ends.
    await page.waitForTimeout(1500);
    await decoders()[0]!.evaluate(() => self.close());
  });
  expect((await marks(page))["decoded"]).toMatchObject({ opening: 1, streamed: 1 });
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(((await marks(page))["extended"] as { seconds: number }).seconds).toBeGreaterThan(80);
  // A second decoder, made at the pick, did the work, and a third waits behind it.
  expect(
    workers.filter((url) => url.includes("audio-decode-worker")).length,
  ).toBeGreaterThanOrEqual(3);
});

// A decoding worker that starts but never answers, as one that dies starting, is given up
// on, and the track is decoded on the page (docs/adr/0034-audio-work-off-the-page.md).
test("streams a track decoded on the page where the decoding worker never answers", async ({
  page,
}) => {
  await page.route(/audio-decode-worker/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "self.close();" }),
  );
  const track = await streamable(page);
  await serve(page, track, []);
  await loadLongTone(page);
  expect((await marks(page))["decoded"]).toMatchObject({ opening: 1, streamed: 1 });
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  expect(((await marks(page))["extended"] as { seconds: number }).seconds).toBeGreaterThan(80);
});

// A seek past what has arrived goes there, and the deck waits, silent, until the audio
// comes, then plays on from the sought place. The wait is not counted as the deck starving
// (docs/adr/0032-listening-like-a-streaming-service.md).
// A track heard again comes from the browser's own cache, asked for by its file's hash,
// which names that file for good (docs/adr/0032-listening-like-a-streaming-service.md).
test("plays a track heard before from the browser's own cache, and asks for none of it again", async ({
  page,
}) => {
  const track = await streamable(page);
  // About ten times faster than the MP3 plays: its 3.8 MB take about 9.5 s to come.
  const server = await paced(track, { latency: 150, bytesPerSecond: 400_000 });
  // How long the whole file took to come and be decoded, from the deck's load.
  const whole = async () => {
    await expect
      .poll(async () => (await marks(page))["extended"], { timeout: 30_000 })
      .toBeDefined();
    const at = await times(page);
    return at["extended"]! - at["load started"]!;
  };
  try {
    await loadLongTone(page, server.address);
    const first = await whole();
    // Picked again on a fresh page, as by a listener who comes back to it.
    await loadLongTone(page, server.address);
    const again = await whole();
    expect(server.asked).toEqual(["sha256-test"]);
    expect(first).toBeGreaterThan(5_000);
    expect(again).toBeLessThan(2_000);
  } finally {
    await server.close();
  }
});

// A track played is kept whole in the browser, and plays again with no network at all
// (docs/adr/0032-listening-like-a-streaming-service.md, "Slice 2's second half").
const keptFiles = (page: Page) =>
  page.evaluate(async () => (await (await caches.open("mleko-tracks")).keys()).length);

test("keeps a track played whole, and plays it again with no network", async ({ page }) => {
  const track = await streamable(page);
  const server = await paced(track, { latency: 40, bytesPerSecond: 2_000_000 });
  // Only what the Player keeps itself: the browser's own cache is left out of it.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  try {
    await loadLongTone(page, server.address);
    // The panel is open while the rest of the track comes, and says it is kept once all
    // of it is, with no need to close it and open it again.
    const library = page.getByRole("group", { name: "Music library" });
    const kept = page.getByRole("group", { name: "Kept tracks" }).locator("p");
    await page.getByRole("button", { name: "Music library" }).click();
    expect(await keptFiles(page)).toBe(0);
    await expect(kept).toHaveText(`Kept: 1 track, ${Math.round(track.length / 1e6)} MB of 2 GB`);
    expect(await keptFiles(page)).toBe(1);
    // With no network at all, the track picked again plays from where it is kept.
    await page.context().setOffline(true);
    await page.evaluate(() => performance.clearMarks());
    await library.getByRole("row", { name: /^Long Tone/ }).dblclick();
    await expect.poll(async () => (await marks(page))["ready"]).toBeDefined();
    await page.getByRole("button", { name: "Close the library" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("meter", { name: "Left output" })).not.toHaveAttribute(
      "aria-valuetext",
      "silent",
    );
    expect(server.asked).toHaveLength(1);
    // The listener can keep more, and can let it all go.
    await page.getByRole("button", { name: "Music library" }).click();
    await page.getByRole("button", { name: "How much to keep" }).click();
    await expect(kept).toContainText("of 5 GB");
    await page.getByRole("button", { name: "Clear the kept tracks" }).click();
    await expect(kept).toHaveText("Kept: none yet, up to 5 GB");
    expect(await keptFiles(page)).toBe(0);
  } finally {
    await page.context().setOffline(false);
    await server.close();
  }
});

test("keeps nothing of a track left before all of it came", async ({ page }) => {
  const track = await streamable(page);
  // About twenty seconds for the whole file to come.
  const server = await paced(track, { latency: 40, bytesPerSecond: 200_000 });
  try {
    await loadLongTone(page, server.address);
    // Left long before the rest came, for a page of its own.
    await page.goto("/?library");
    await page.waitForTimeout(500);
    expect(await keptFiles(page)).toBe(0);
  } finally {
    await server.close();
  }
});

test("waits at a place sought past what has come, and plays from it once it comes", async ({
  page,
}) => {
  const track = await streamable(page);
  // About five times faster than the MP3 plays: its 3.8 MB take about 19 s to come, and the
  // place sought, four fifths of the way, about 15 s: it plays well before the rest has come.
  const server = await paced(track, { latency: 40, bytesPerSecond: 200_000 });
  try {
    await loadLongTone(page, server.address);
    const time = page.getByRole("img", { name: /^Time / });
    const seconds = async () => {
      const [, minutes, rest] = /^Time (\d+):(\d+(?:\.\d)?)$/.exec(
        (await time.getAttribute("aria-label")) ?? "",
      )!;
      return Number(minutes) * 60 + Number(rest);
    };
    await page.getByRole("button", { name: "Play", exact: true }).click();
    // Sought at four fifths of the way: far past what has come.
    const cue = page.getByRole("slider", { name: "Track position", exact: true });
    const box = (await cue.boundingBox())!;
    await cue.click({ position: { x: box.width * 0.8, y: box.height / 2 } });
    await expect.poll(seconds).toBeGreaterThan(60);
    const sought = await seconds();
    expect((await marks(page))["extended"]).toBeUndefined();
    const left = page.getByRole("meter", { name: "Left output" });
    // It waits there, silent, while the audio is still on its way, and the display says so.
    const waiting = page.getByRole("img", { name: /^Signal path: .*, waiting for the audio$/ });
    await expect(waiting).toBeAttached();
    await page.waitForTimeout(1500);
    await expect(waiting).toBeAttached();
    expect((await marks(page))["extended"]).toBeUndefined();
    expect(Math.abs((await seconds()) - sought)).toBeLessThan(0.2);
    await expect(left).toHaveAttribute("aria-valuetext", "silent");
    // The audio reaches it: the deck plays on from the sought place.
    await expect
      .poll(async () => (await seconds()) - sought, { timeout: 30_000 })
      .toBeGreaterThan(1);
    await expect(left).not.toHaveAttribute("aria-valuetext", "silent");
    // WAIT goes out as the place comes, not only once all of it has.
    await expect(waiting).not.toBeAttached();
    expect((await marks(page))["extended"]).toBeUndefined();
    // Waiting where it was sent is not the deck starving.
    expect((await marks(page))["underran"]).toBeUndefined();
  } finally {
    await server.close();
  }
});

// A FLAC from the library streams, at 16 bits or 24: decoded as it arrives by the decoding
// worker, its samples are decodeAudioData's (decoders.spec.ts), and the display says what
// it is. The worker is handed the FLAC's description block, which an MP3 has none of.
for (const [name, rate, depth] of [
  ["chain-44100.flac", 44100, "16-bit"],
  ["tone24-96000.flac", 96000, "24-bit"],
] as const)
  test(`streams a ${depth} FLAC from the library, and says so on the display`, async ({ page }) => {
    await page.goto("/?library");
    const device = await page.evaluate(() => new AudioContext().sampleRate);
    const kilohertz = (hertz: number) => `${Number((hertz / 1000).toFixed(1))} kHz`;
    await serve(
      page,
      new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))),
      [],
    );
    await loadLongTone(page);
    expect((await marks(page))["decoded"]).toMatchObject({ opening: 1, streamed: 1 });
    await expect
      .poll(async () => (await marks(page))["analysed"], { timeout: 30_000 })
      .toBeDefined();
    const way = rate === device ? "played as is" : `resampled to ${kilohertz(device)}`;
    await expect(
      page.getByRole("img", { name: `Signal path: ${kilohertz(rate)}, ${depth}, ${way}` }),
    ).toBeAttached();
  });

// A decoding worker that dies while a track is on its way gives nothing back, and nothing
// else says so. Once it has been sent frames and given nothing for 5 s, the load fails,
// saying how much came, and the deck keeps that (docs/adr/0034-audio-work-off-the-page.md).
test("says the track stopped short where its decoding worker dies on the way", async ({ page }) => {
  const track = await streamable(page);
  // The whole file takes about 9.5 s to come: the worker dies with most of it to come.
  const server = await paced(track, { latency: 40, bytesPerSecond: 400_000 });
  try {
    await loadLongTone(page, server.address);
    // The track's worker, and the one kept ready for the next, close as a crashed one ends.
    for (const worker of page.workers())
      if (worker.url().includes("audio-decode-worker")) await worker.evaluate(() => self.close());
    const status = page.locator("#status");
    await expect(status).toContainText("the decoding worker stopped answering", {
      timeout: 15_000,
    });
    await expect(status).toContainText("only its first");
    // The deck still holds what came, and the track was not taken for whole.
    await expect(page.getByRole("slider", { name: "Track position", exact: true })).toBeVisible();
    expect((await marks(page))["extended"]).toBeUndefined();
  } finally {
    await server.close();
  }
});

// The scrub dial drags the record only as far as has come: the edge of what has arrived
// stops it, as a track's end does, and that is not the deck starving. Nor does the record
// run on to where the hand reached once the audio comes
// (docs/adr/0032-listening-like-a-streaming-service.md).
test("stops the scrub dial at the edge of what has come, uncounted, and does not run on", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const track = await streamable(page);
  // About 1.4 times faster than the MP3 plays: 18 s of it has come about 13 s in.
  const server = await paced(track, { latency: 40, bytesPerSecond: 60_000 });
  try {
    await loadLongTone(page, server.address);
    const time = page.getByRole("img", { name: /^Time / });
    const seconds = async () => {
      const [, minutes, rest] = /^Time (\d+):(\d+(?:\.\d)?)$/.exec(
        (await time.getAttribute("aria-label")) ?? "",
      )!;
      return Number(minutes) * 60 + Number(rest);
    };
    // Eighty eighths of a turn: 18 s on, far past the second or so that has come.
    const dial = page.getByRole("spinbutton", { name: "Scrub" });
    for (let press = 0; press < 80; press++) await dial.press("PageUp");
    await page.waitForTimeout(1500);
    const stopped = await seconds();
    expect(stopped).toBeLessThan(10);
    expect((await marks(page))["underran"]).toBeUndefined();
    // Long after 18 s of it has come, the record is still where the edge stopped it.
    await page.waitForTimeout(15_000);
    expect(await seconds()).toBeLessThan(stopped + 1);
    expect((await marks(page))["underran"]).toBeUndefined();
  } finally {
    await server.close();
  }
});

test("sounds from what came, before the rest of it has come", async ({ page }) => {
  await serve(page, await streamable(page), [], { breakAt: 512 * 1024 });
  await loadLongTone(page);
  await page.getByRole("button", { name: "Music library" }).click();
  const left = page.getByRole("meter", { name: "Left output" });
  await expect(left).toHaveAttribute("aria-valuetext", "silent");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The tone is on the left channel, and only the first of the file ever arrived.
  await expect(left).not.toHaveAttribute("aria-valuetext", "silent");
});

test("keeps what came on the deck when the rest never comes, and says how much arrived", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  await serve(page, await streamable(page), ranges, { breakAt: 512 * 1024 });
  await loadLongTone(page);
  // The rest is asked for three times, from the last byte that came, and then the load is
  // said to have failed.
  await expect(page.locator("#status")).toContainText("only its first", { timeout: 15_000 });
  await expect(page.locator("#status")).toContainText("The library could not send the track");
  expect(ranges).toEqual([undefined, ...Array(3).fill(`bytes=${512 * 1024}-`)]);
  // The deck still holds the track, as long as what came and no longer.
  await expect(page.getByRole("slider", { name: "Track position", exact: true })).toBeVisible();
  expect((await marks(page))["extended"]).toBeUndefined();
  // Nothing of it is kept to play again: only a file that came whole is.
  expect(await keptFiles(page)).toBe(0);
});

test("goes today's way, opening then whole, for an MP3 with nothing to trim it by", async ({
  page,
}) => {
  const ranges: Array<string | undefined> = [];
  const track = longTrack("left-tone.mp3", 200, false);
  await page.goto("/?library");
  await serve(page, track, ranges);
  await loadLongTone(page);
  const early = await marks(page);
  // As much as had come once its head was held: at least today's head.
  expect(early["decode started"]).toMatchObject({ of: track.length });
  expect((early["decode started"] as { bytes: number }).bytes).toBeGreaterThanOrEqual(1536 * 1024);
  expect(early["decoded"]).toMatchObject({ opening: 1 });
  expect(early["decoded"]).not.toHaveProperty("streamed");
  const opening = (early["decoded"] as { seconds: number }).seconds;
  await expect.poll(async () => (await marks(page))["analysed"], { timeout: 30_000 }).toBeDefined();
  // Still one request, read to its end.
  expect(ranges).toEqual([undefined]);
  expect(((await marks(page))["extended"] as { seconds: number }).seconds).toBeGreaterThan(
    opening * 2,
  );
});
