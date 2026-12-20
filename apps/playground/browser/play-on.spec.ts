import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, expect, type Page } from "@playwright/test";

// Playing on through the list a track was picked from, and the keys that move through
// it (docs/adr/0032-listening-like-a-streaming-service.md, "Slice 3, play on").

const key = "mleko_fixture";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, range, content-type, traceparent, b3",
  "access-control-expose-headers": "content-range, content-length, accept-ranges, etag",
  "access-control-max-age": "3600",
};

/** A tone of `seconds`, as a 16-bit stereo WAV at 44.1 kHz, its pitch telling one from another. */
const tone = (seconds: number, hz: number) => {
  const rate = 44_100;
  const frames = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + frames * 4);
  const view = new DataView(bytes.buffer);
  const text = (at: number, word: string) =>
    [...word].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + frames * 4, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, frames * 4, true);
  for (let frame = 0; frame < frames; frame++) {
    const sample = Math.round(Math.sin((2 * Math.PI * hz * frame) / rate) * 0.3 * 32_767);
    view.setInt16(44 + frame * 4, sample, true);
    view.setInt16(46 + frame * 4, sample, true);
  }
  return bytes;
};

type Listed = {
  readonly id: string;
  readonly title: string;
  readonly audio: Uint8Array;
  // How long its audio is held back before it is sent, in milliseconds.
  readonly delay?: number;
};

/** One of Mleko's servers, listing `tracks` in order, and counting each ask for audio. */
async function serving(tracks: ReadonlyArray<Listed>) {
  const asked: Array<string> = [];
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://here");
    const send = (status: number, body: object) => {
      response.writeHead(status, { ...cors, "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "OPTIONS") return void response.writeHead(204, cors).end();
    if (request.headers.authorization !== `Bearer ${key}`)
      return send(401, { mleko: { asks: "key" } });
    const summary = (track: Listed) => ({
      title: track.title,
      artist: "The Tones",
      album: "Play On",
      media: `sha256-${track.id}`,
      contentType: "audio/wav",
      bytes: track.audio.length,
    });
    if (pathname === "/") return send(200, { mleko: { id: "test", name: "mleko test" } });
    if (pathname === "/tracks")
      return send(200, {
        entries: tracks.map((track) => ({ id: track.id, ...summary(track) })),
        cursor: null,
      });
    const [, , id, audio] = pathname.split("/");
    const track = tracks.find((one) => one.id === id);
    if (track === undefined) return send(404, {});
    if (audio === undefined) return send(200, summary(track));
    asked.push(track.id);
    if (track.delay) await new Promise((later) => setTimeout(later, track.delay));
    response.writeHead(200, {
      ...cors,
      "content-type": "audio/wav",
      "content-length": String(track.audio.length),
    });
    response.end(track.audio);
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

/** Each time a milestone was marked, in milliseconds from the page's start. */
const each = (page: Page, milestone: string) =>
  page.evaluate(
    (name) => performance.getEntriesByName(`mleko:${name}`).map((mark) => mark.startTime),
    milestone,
  );

/** Connects to the stand-in, lists its tracks, and picks the first, leaving it ready. */
async function pickFirst(page: Page, address: string) {
  await page.goto("/?library");
  await page.getByRole("button", { name: "Music library" }).click();
  await page.getByLabel("Library address").fill(address);
  await page.getByLabel("Library password or key").fill(key);
  await page.getByLabel("Library password or key").press("Enter");
  const library = page.getByRole("group", { name: "Music library" });
  await expect(library.getByRole("status")).toContainText("mleko test");
  await library.getByRole("row", { name: /^First/ }).dblclick();
  await expect.poll(async () => (await each(page, "ready")).length).toBe(1);
  await page.getByRole("button", { name: "Close the library" }).click();
}

const title = (page: Page) => page.locator(".player-title");
const next = (page: Page) => page.locator(".player-next");

test("plays on through the list a track was picked from, each track once, and stops at its end", async ({
  page,
}) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(1.5, 440) },
    { id: "two", title: "Second", audio: tone(1.5, 550) },
    { id: "three", title: "Third", audio: tone(1.5, 660) },
  ]);
  try {
    await pickFirst(page, server.address);
    await expect(next(page)).toHaveText("Next: Second · The Tones");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    // On it goes, playing, without a press.
    await expect(title(page)).toContainText("Second", { timeout: 10_000 });
    await expect(next(page)).toHaveText("Next: Third · The Tones");
    await expect(title(page)).toContainText("Third", { timeout: 10_000 });
    await expect(next(page)).toHaveCount(0);
    // The last stops where it ends, as a track with nothing after it always has.
    await expect(page.locator("#status")).toContainText("Finished", { timeout: 10_000 });
    expect(server.asked).toEqual(["one", "two", "three"]);
    // Each next was read ahead and queued on the deck, which turned to it on the sample:
    // started once, it never stopped until the last one ended (slice 3c).
    expect((await each(page, "sounding")).length).toBe(1);
    expect((await each(page, "turned")).length).toBe(2);
    expect((await each(page, "ended")).length).toBe(1);
    expect((await each(page, "underran")).length).toBe(0);
  } finally {
    await server.close();
  }
});

/** How many tracks the Player keeps whole in the browser. */
const keptFiles = (page: Page) =>
  page.evaluate(async () => (await (await caches.open("mleko-tracks")).keys()).length);

test("reads the next ahead once the track on the deck has come, and plays it on with the server gone", async ({
  page,
}) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(2, 440) },
    { id: "two", title: "Second", audio: tone(2, 550) },
  ]);
  try {
    await pickFirst(page, server.address);
    // The first has come and is kept, and the second is read ahead beside it, unplayed.
    await expect.poll(() => keptFiles(page)).toBe(2);
    expect(server.asked).toEqual(["one", "two"]);
    expect((await each(page, "sounding")).length).toBe(0);
    // With the server gone, the second still plays on.
    await server.close();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(title(page)).toContainText("Second", { timeout: 10_000 });
    // Queued on the deck, it took the needle on the sample: no stop and no start again.
    await expect.poll(async () => (await each(page, "turned")).length).toBe(1);
    expect((await each(page, "sounding")).length).toBe(1);
  } finally {
    await server.close();
  }
});

test("moves on with NEXT, back with PREV in a track's first seconds, and to its start after", async ({
  page,
}) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(8, 440) },
    { id: "two", title: "Second", audio: tone(8, 550) },
  ]);
  const position = page.getByRole("slider", { name: "Track position", exact: true });
  try {
    await pickFirst(page, server.address);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Next track" }).click();
    await expect(title(page)).toContainText("Second");
    // Moved on while playing, it plays.
    await expect.poll(async () => (await each(page, "sounding")).length).toBe(2);
    // Nothing past the last.
    await page.getByRole("button", { name: "Next track" }).click();
    expect(server.asked).toEqual(["one", "two"]);
    // Past its first three seconds, PREV goes back to the start of the track playing.
    await page.waitForTimeout(3_500);
    await page.getByRole("button", { name: "Previous track" }).click();
    await expect(position).toHaveAttribute("aria-valuetext", /^0:0[0-1]/);
    await expect(title(page)).toContainText("Second");
    // Within them, to the track before.
    await page.getByRole("button", { name: "Previous track" }).click();
    await expect(title(page)).toContainText("First");
    await expect.poll(async () => (await each(page, "sounding")).length).toBe(4);
    // Played whole once, the first is kept, and comes back with no ask.
    expect(server.asked).toEqual(["one", "two"]);
  } finally {
    await server.close();
  }
});

/**
 * Holds back every read of a kept track by `ms` from now on, as a busy device might, so
 * a load from the kept tracks is still under way when the track playing ends.
 */
const slowKept = (page: Page, ms: number) =>
  page.evaluate((hold) => {
    const match = Cache.prototype.match;
    Cache.prototype.match = function (...args: Parameters<Cache["match"]>) {
      return new Promise((later) => setTimeout(later, hold)).then(() => match.apply(this, args));
    };
  }, ms);

/** Plays the first and waits until the second is read ahead, kept and queued after it. */
async function queuedSecond(page: Page) {
  await expect.poll(() => keptFiles(page)).toBe(2);
  // Kept, it is decoded and queued on the deck at once.
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Play", exact: true }).click();
}

test("a new pick lets the queued track go: the track playing ends and does not turn to it", async ({
  page,
}) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(2, 440) },
    { id: "two", title: "Second", audio: tone(2, 550) },
    { id: "three", title: "Third", audio: tone(2, 660), delay: 4_000 },
  ]);
  try {
    await pickFirst(page, server.address);
    await queuedSecond(page);
    // Picked while the first plays, the third is still on its way when the first ends.
    await page.getByRole("button", { name: "Music library" }).click();
    await page
      .getByRole("group", { name: "Music library" })
      .getByRole("row", { name: /^Third/ })
      .dblclick();
    await page.getByRole("button", { name: "Close the library" }).click();
    await expect.poll(async () => (await each(page, "ended")).length, { timeout: 5_000 }).toBe(1);
    await expect(title(page)).toContainText("Third", { timeout: 10_000 });
    expect((await each(page, "turned")).length).toBe(0);
    await expect(next(page)).toHaveCount(0);
  } finally {
    await server.close();
  }
});

test("NEXT moves the queue on once, even where the track playing ends before the next is in", async ({
  page,
}) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(2, 440) },
    { id: "two", title: "Second", audio: tone(2, 550) },
    { id: "three", title: "Third", audio: tone(2, 660) },
  ]);
  try {
    await pickFirst(page, server.address);
    await queuedSecond(page);
    await slowKept(page, 3_000);
    await page.getByRole("button", { name: "Next track" }).click();
    await expect.poll(async () => (await each(page, "ended")).length, { timeout: 5_000 }).toBe(1);
    await expect(title(page)).toContainText("Second", { timeout: 10_000 });
    // The second is the one playing, and the third is still to come.
    await expect(next(page)).toHaveText("Next: Third · The Tones");
    expect((await each(page, "turned")).length).toBe(0);
  } finally {
    await server.close();
  }
});

test("lets the queue go for a file of the listener's own", async ({ page }) => {
  const server = await serving([
    { id: "one", title: "First", audio: tone(1.5, 440) },
    { id: "two", title: "Second", audio: tone(1.5, 550) },
  ]);
  try {
    await pickFirst(page, server.address);
    await expect(next(page)).toHaveText("Next: Second · The Tones");
    await page
      .getByLabel("MP3 audio")
      .setInputFiles({ name: "own.wav", mimeType: "audio/wav", buffer: Buffer.from(tone(1, 330)) });
    await expect.poll(async () => (await each(page, "ready")).length).toBe(2);
    await expect(next(page)).toHaveCount(0);
  } finally {
    await server.close();
  }
});
