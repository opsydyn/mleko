import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, test, expect, type Page } from "@playwright/test";

// How the Player listens over a real network (docs/adr/0032-listening-like-a-streaming-service.md):
// how long a track takes from being picked to sounding, and how often the deck then has
// nothing to play, for our own server and for Navidrome, over a good link and a slow one,
// which the browser imitates. Nothing is cached between runs, except in the cases of a track
// heard again, which play it once and then pick it again.
//
// It needs four-minute tracks and servers of its own, so it runs only when asked:
//
//   ./apps/playground/bench/own-up.sh     our own server, on this machine
//   ./apps/playground/bench/up.sh         Navidrome, in Docker (MLEKO_BENCH_NAVIDROME=1)
//   bun run build
//   MLEKO_BENCH=1 bunx playwright test --config apps/playground/playwright.config.ts listening
//
// The timings go to apps/playground/bench/results/listening.json and to the test's output.

test.skip(process.env.MLEKO_BENCH !== "1", "Set MLEKO_BENCH=1 to benchmark");
test.setTimeout(30 * 60_000);

const runs = 7;
// How long the first run of each case plays on, while the rest of the track arrives.
const listenSeconds = 30;

/** The links ADR 0032 judges by, as Chrome's network emulation takes them. */
const links = {
  good: { latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 },
  slow: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 },
} as const;

const tracks = ["Bench Lossless", "Bench Lossy"] as const;

const own = fileURLToPath(new URL("../bench/.own/", import.meta.url));
const ownKey = () => /^MLEKO_OWNER_KEY=(.*)$/m.exec(readFileSync(`${own}env`, "utf8"))?.[1] ?? "";

/** Each server the benchmark can ask, and how the library panel connects to it. */
const servers = [
  {
    name: "own",
    here: () => existsSync(`${own}address`),
    connect: async (page: Page) => {
      await page.getByLabel("Library address").fill(readFileSync(`${own}address`, "utf8").trim());
      await page.getByLabel("Library password or key").fill(ownKey());
      await page.getByLabel("Library password or key").press("Enter");
    },
  },
  {
    name: "navidrome",
    here: () => process.env.MLEKO_BENCH_NAVIDROME === "1",
    // The account compose.yaml makes in the container. It exists nowhere else.
    connect: async (page: Page) => {
      await page.getByLabel("Library address").fill("127.0.0.1:4534");
      await page.getByLabel("Library username").fill("admin");
      await page.getByLabel("Library password or key").fill("fixture-password");
      await page.getByLabel("Library password or key").press("Enter");
    },
  },
] as const;

type Mark = { readonly at: number; readonly detail: Record<string, number> | null };
/** The milestones marked since the page last cleared them, the last of each name. */
const milestones = (page: Page): Promise<Record<string, Mark>> =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter((mark) => mark.name.startsWith("mleko:"))
        .map((mark) => [
          mark.name.slice("mleko:".length),
          { at: mark.startTime, detail: (mark as PerformanceMark).detail },
        ]),
    ),
  );
const between = (marks: Record<string, Mark>, from: string, to: string) =>
  Math.round((marks[to]?.at ?? Number.NaN) - (marks[from]?.at ?? Number.NaN));

const quantile = (values: ReadonlyArray<number>, q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? Number.NaN;
};

const results: Record<string, unknown> = {};
test.afterAll(() => {
  const dir = new URL("../bench/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}listening.json`, JSON.stringify(results, null, 2) + "\n");
});

/** Opens the library on a fresh page, connects, and finds the track's row. */
async function find(page: Page, server: (typeof servers)[number], title: string) {
  await page.goto("/?library");
  await page.getByRole("button", { name: "Music library" }).click();
  await server.connect(page);
  const panel = page.getByRole("group", { name: "Music library" });
  await expect(panel.getByRole("status")).not.toContainText("Not connected");
  await page.getByLabel("Search the library").fill(title);
  await page.getByLabel("Search the library").press("Enter");
  const row = panel.getByRole("row", { name: new RegExp(`^${title}`) });
  // A search may find more than one: the first of them is enough to know it has answered.
  await expect(row.first()).toBeVisible();
  return row;
}

for (const server of servers)
  for (const [link, conditions] of Object.entries(links))
    for (const title of tracks)
      test(`${title} from the ${server.name} server over a ${link} link`, async ({ page }) => {
        test.skip(!server.here(), `The ${server.name} server is not running`);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        const all: Array<Record<string, number>> = [];
        let underruns = 0;
        for (let run = 0; run < runs; run++) {
          const row = await find(page, server, title);
          // Only the track's own requests go over the imitated link, not the connecting.
          await cdp.send("Network.emulateNetworkConditions", { offline: false, ...conditions });
          await page.evaluate(() => performance.clearMarks());
          await row.dblclick();
          await expect
            .poll(async () => (await milestones(page))["ready"], { timeout: 120_000 })
            .toBeDefined();
          await page.getByRole("button", { name: "Play", exact: true }).click();
          await expect.poll(async () => (await milestones(page))["sounding"]).toBeDefined();
          const marks = await milestones(page);
          const ready = between(marks, "library asked", "ready");
          const play = between(marks, "play asked", "sounding");
          all.push({ ready, play, sound: ready + play });
          if (run === 0) {
            // The first run plays on while the rest arrives, and counts what starved.
            await page.waitForTimeout(listenSeconds * 1000);
            underruns = (await milestones(page))["underran"]?.detail?.["count"] ?? 0;
          }
          await cdp.send("Network.emulateNetworkConditions", {
            offline: false,
            latency: 0,
            downloadThroughput: -1,
            uploadThroughput: -1,
          });
        }
        const steps = ["ready", "play", "sound"] as const;
        const summary = Object.fromEntries(
          steps.map((step) => {
            const values = all.map((one) => one[step] ?? Number.NaN);
            return [
              step,
              { p50: quantile(values, 0.5), p95: quantile(values, 0.95), first: values[0] },
            ];
          }),
        );
        const name = `${server.name} ${link} ${title}`;
        results[name] = { runs: all, summary, underruns: { blocks: underruns, listenSeconds } };
        console.log(name, JSON.stringify(summary), `underruns ${underruns} in ${listenSeconds} s`);
      });

/**
 * The next, played on: ADR 0032's second target, no gap to the next. The first of the
 * listed tracks is picked and played, the needle is sent to its last seconds, and the gap
 * is timed from its end to the next one sounding. Nothing is kept between runs. Since slice
 * 3b, the next is read ahead once the first has come, and the run waits for it.
 */
for (const server of servers)
  for (const [link, conditions] of Object.entries(links))
    test(`the next, played on, from the ${server.name} server over a ${link} link`, async ({
      page,
    }) => {
      test.skip(!server.here(), `The ${server.name} server is not running`);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      const gaps: Array<number> = [];
      let underruns = 0;
      let turns = 0;
      for (let run = 0; run < runs; run++) {
        await find(page, server, "Bench");
        await page.evaluate(async () => {
          await caches.delete("mleko-tracks");
          localStorage.removeItem("mleko/kept-tracks");
        });
        const panel = page.getByRole("group", { name: "Music library" });
        const first = panel.getByRole("row").filter({ hasText: "Bench" }).first();
        await first.dblclick();
        await expect
          .poll(async () => (await milestones(page))["ready"], { timeout: 120_000 })
          .toBeDefined();
        await page.getByRole("button", { name: "Close the library" }).click();
        // The rest of the first arrives at full speed, and the next is read ahead after it
        // (slice 3b): the link is imitated for what the end itself asks.
        await expect
          .poll(async () => (await milestones(page))["extended"], { timeout: 120_000 })
          .toBeDefined();
        await expect
          .poll(
            () =>
              page.evaluate(async () => (await (await caches.open("mleko-tracks")).keys()).length),
            { timeout: 120_000 },
          )
          .toBe(2);
        await cdp.send("Network.emulateNetworkConditions", { offline: false, ...conditions });
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await expect.poll(async () => (await milestones(page))["sounding"]).toBeDefined();
        // To its last two seconds or so.
        const wave = page.getByRole("slider", { name: "Track position", exact: true });
        const box = (await wave.boundingBox())!;
        await page.mouse.click(box.x + box.width * 0.992, box.y + box.height / 2);
        await page.evaluate(() => performance.clearMarks());
        // Queued on the deck, the next takes it on the sample (slice 3c): no gap at all.
        // Where it was not queued in time, the gap is from the end to the next sounding.
        await expect
          .poll(
            async () => {
              const marks = await milestones(page);
              return marks["turned"] ?? marks["sounding"];
            },
            { timeout: 120_000 },
          )
          .toBeDefined();
        const marks = await milestones(page);
        gaps.push(marks["turned"] ? 0 : between(marks, "ended", "sounding"));
        turns += marks["turned"] ? 1 : 0;
        underruns = Math.max(underruns, marks["underran"]?.detail?.["count"] ?? 0);
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
      }
      const summary = { p50: quantile(gaps, 0.5), p95: quantile(gaps, 0.95), first: gaps[0] };
      const name = `${server.name} ${link} played on`;
      results[name] = { gaps, summary, underruns, turns };
      console.log(
        name,
        "gap",
        JSON.stringify(summary),
        `turned ${turns}/${runs}`,
        `underruns ${underruns}`,
      );
    });

/**
 * A track heard again, ADR 0032's third target: played once, whole, then picked again on a
 * fresh page, and timed as the others are. It runs on a Chrome profile of its own, with a
 * cache on disk as a listener's Chrome has. Playwright's own contexts are private windows,
 * whose cache in memory keeps nothing the size of these tracks.
 */
for (const server of servers)
  for (const [link, conditions] of [...Object.entries(links), ["no", undefined] as const])
    for (const title of tracks)
      test(`${title} heard again from the ${server.name} server over ${link === "no" ? "no" : `a ${link}`} link`, async () => {
        test.skip(!server.here(), `The ${server.name} server is not running`);
        const { channel, baseURL, viewport, deviceScaleFactor, launchOptions } =
          test.info().project.use;
        const profile = mkdtempSync(join(tmpdir(), "mleko-heard-again-"));
        const context = await chromium.launchPersistentContext(profile, {
          ...launchOptions,
          ...(channel === undefined ? {} : { channel }),
          ...(baseURL === undefined ? {} : { baseURL }),
          ...(viewport === undefined ? {} : { viewport }),
          ...(deviceScaleFactor === undefined ? {} : { deviceScaleFactor }),
        });
        try {
          const page = context.pages()[0] ?? (await context.newPage());
          const cdp = await context.newCDPSession(page);
          await cdp.send("Network.enable");
          // Whether each answer for the audio came from the cache, in the order they came.
          const cached: Array<boolean> = [];
          cdp.on("Network.responseReceived", ({ response }) => {
            if (new URL(response.url).pathname.endsWith("/audio"))
              cached.push(response.fromDiskCache === true);
          });
          // Heard once, whole, over this machine's own link.
          await (await find(page, server, title)).dblclick();
          await expect
            .poll(async () => (await milestones(page))["extended"], { timeout: 300_000 })
            .toBeDefined();
          // And kept whole by the Player, once all of it has been written.
          await expect
            .poll(() =>
              page.evaluate(async () => (await (await caches.open("mleko-tracks")).keys()).length),
            )
            .toBe(1);
          const heard = cached.length;
          const all: Array<Record<string, number>> = [];
          for (let run = 0; run < runs; run++) {
            const row = await find(page, server, title);
            // With no network, nothing at all can be asked: the track plays from where the
            // Player kept it, or not at all.
            await cdp.send(
              "Network.emulateNetworkConditions",
              conditions === undefined
                ? { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }
                : { offline: false, ...conditions },
            );
            await page.evaluate(() => performance.clearMarks());
            await row.dblclick();
            await expect
              .poll(async () => (await milestones(page))["ready"], { timeout: 120_000 })
              .toBeDefined();
            await page.getByRole("button", { name: "Play", exact: true }).click();
            await expect.poll(async () => (await milestones(page))["sounding"]).toBeDefined();
            const marks = await milestones(page);
            const ready = between(marks, "library asked", "ready");
            const play = between(marks, "play asked", "sounding");
            all.push({ ready, play, sound: ready + play });
            await cdp.send("Network.emulateNetworkConditions", {
              offline: false,
              latency: 0,
              downloadThroughput: -1,
              uploadThroughput: -1,
            });
          }
          const again = cached.slice(heard);
          const steps = ["ready", "play", "sound"] as const;
          const summary = Object.fromEntries(
            steps.map((step) => {
              const values = all.map((one) => one[step] ?? Number.NaN);
              return [
                step,
                { p50: quantile(values, 0.5), p95: quantile(values, 0.95), first: values[0] },
              ];
            }),
          );
          const fromCache = again.filter(Boolean).length;
          const name = `${server.name} ${link} ${title} heard again`;
          results[name] = { runs: all, summary, audio: { asked: again.length, fromCache } };
          console.log(
            name,
            JSON.stringify(summary),
            `audio from cache ${fromCache} of ${again.length}`,
          );
        } finally {
          await context.close();
          rmSync(profile, { recursive: true, force: true });
        }
      });
