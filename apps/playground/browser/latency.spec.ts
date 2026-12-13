import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";

// Stage 0's baseline: how long the Player takes from being given a track to having it ready,
// and from Play to sound, for a file picked on this machine and for one fetched from a
// Navidrome. It reads the milestones the Player marks on its timeline (src/milestones.ts).
//
// It needs four-minute tracks and their own Navidrome, so it runs only when asked:
//
//   ./apps/playground/bench/up.sh
//   MLEKO_BENCH=1 bunx playwright test --config apps/playground/playwright.config.ts latency
//
// The timings go to apps/playground/bench/results/latency.json and to the test's output.

test.skip(process.env.MLEKO_BENCH !== "1", "Set MLEKO_BENCH=1 after ./bench/up.sh to benchmark");
test.setTimeout(10 * 60_000);

const runs = 7;
const album = fileURLToPath(new URL("../bench/music/Bench Artist/Bench Album/", import.meta.url));
const tracks = [
  { title: "Bench Lossless", file: "01 - Bench Lossless.flac", mimeType: "audio/flac" },
  { title: "Bench Lossy", file: "02 - Bench Lossy.mp3", mimeType: "audio/mpeg" },
] as const;

/** The milestones marked since the page last cleared them, in milliseconds from its start. */
const milestones = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [mark.name.slice("mleko:".length), mark.startTime]),
    ),
  );
const clear = (page: Page) => page.evaluate(() => performance.clearMarks());
// A load is over once the track is analysed, which now comes after it is ready to play.
const markedReady = (page: Page) =>
  expect.poll(async () => (await milestones(page))["analysed"], { timeout: 60_000 }).toBeDefined();

/** The time between two milestones, in whole milliseconds. */
const between = (marks: Record<string, number>, from: string, to: string) =>
  Math.round((marks[to] ?? Number.NaN) - (marks[from] ?? Number.NaN));

type Run = Record<string, number>;
/** What a load took, step by step. */
const loadRun = (marks: Record<string, number>, from: string): Run => ({
  ...(from === "library asked"
    ? { fetch: between(marks, "library asked", "library fetched") }
    : {}),
  read: between(marks, "load started", "decode started"),
  // The opening, where the track has one, else the whole.
  decode: between(marks, "decode started", "decoded"),
  install: between(marks, "decoded", "ready"),
  total: between(marks, from, "ready"),
  // Behind the playable deck: the whole track joining the opening, then analysis.
  rest: between(marks, "ready", "extended"),
  analysed: between(marks, "ready", "analysed"),
});

const quantile = (values: ReadonlyArray<number>, q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? Number.NaN;
};
const summary = (all: ReadonlyArray<Run>) =>
  Object.fromEntries(
    Object.keys(all[0] ?? {}).map((step) => {
      const values = all.map((run) => run[step] ?? Number.NaN);
      return [step, { p50: quantile(values, 0.5), p95: quantile(values, 0.95), first: values[0] }];
    }),
  );

const results: Record<string, unknown> = {};
test.afterAll(() => {
  const dir = new URL("../bench/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}latency.json`, JSON.stringify(results, null, 2) + "\n");
});

/** Presses Play on what deck A holds, and times it to sounding. */
async function playTimed(page: Page) {
  await clear(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => (await milestones(page))["sounding"]).toBeDefined();
  const marks = await milestones(page);
  const latency = await page.evaluate(() =>
    performance
      .getEntriesByName("mleko:sounding")
      .map((mark) => (mark as PerformanceMark).detail as Record<string, number>)
      .at(-1),
  );
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  return { play: between(marks, "play asked", "sounding"), ...latency };
}

for (const track of tracks) {
  test(`a ${track.title} file picked on this machine`, async ({ page }) => {
    await page.goto("/");
    const all: Array<Run> = [];
    const plays: Array<unknown> = [];
    for (let run = 0; run < runs; run++) {
      await clear(page);
      await page.getByLabel("MP3 audio").setInputFiles(`${album}${track.file}`);
      await markedReady(page);
      all.push(loadRun(await milestones(page), "load started"));
      plays.push(await playTimed(page));
    }
    results[`local ${track.title}`] = { runs: all, summary: summary(all), plays };
    console.log(`local ${track.title}`, JSON.stringify(summary(all)), JSON.stringify(plays[0]));
  });

  test(`a ${track.title} track fetched from Navidrome`, async ({ page }) => {
    await page.goto("/?library");
    await page.getByRole("button", { name: "Music library" }).click();
    await page.getByLabel("Library address").fill("127.0.0.1:4534");
    await page.getByLabel("Library username").fill("admin");
    await page.getByLabel("Library password").fill("fixture-password");
    await page.getByLabel("Library password").press("Enter");
    const panel = page.getByRole("group", { name: "Music library" });
    await expect(panel.getByRole("status")).toContainText("navidrome");
    await page.getByLabel("Search the library").fill(track.title);
    await page.getByLabel("Search the library").press("Enter");
    const row = panel.getByRole("button", { name: new RegExp(`^${track.title}`) });
    const all: Array<Run> = [];
    for (let run = 0; run < runs; run++) {
      await clear(page);
      await row.click();
      await markedReady(page);
      all.push(loadRun(await milestones(page), "library asked"));
    }
    results[`remote ${track.title}`] = { runs: all, summary: summary(all) };
    console.log(`remote ${track.title}`, JSON.stringify(summary(all)));
  });
}
