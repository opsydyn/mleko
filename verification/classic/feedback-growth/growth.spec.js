import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import {
  createReadStream,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { compare } from "./pixels";
import { observeGpu } from "./gpu-probe";
const {
  WIDMO_GROWTH_OUTPUT: output,
  WIDMO_TRACE_JOBS: manifest,
  WIDMO_CONTROLS: controls,
} = process.env;
const jobs = JSON.parse(readFileSync(manifest));
const selected = JSON.parse(readFileSync(controls))
  .filter((row) => row.passes.previous)
  .sort((a, b) => Number(b.name.startsWith("Goody")) - Number(a.name.startsWith("Goody")));
for (const row of selected)
  test(row.name, async ({ browser }) => {
    test.setTimeout(300000);
    const job = jobs.find((j) => j.sha256 === row.sha256);
    expect(createHash("sha256").update(readFileSync(job.file)).digest("hex")).toBe(row.sha256);
    const dir = mkdtempSync(join(output, "series-"));
    const server = createServer((req, res) => {
      if (!/^\/[1-9][0-9]*-(previous|warp|motion|border)\.rgba$/.test(req.url)) {
        res.writeHead(404).end();
        return;
      }
      const path = join(dir, req.url.slice(1));
      if (!existsSync(path)) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", "*");
      createReadStream(path).pipe(res);
    });
    try {
      execFileSync(process.env.WIDMO_REFERENCE, [job.file, dir], {
        env: {
          ...process.env,
          WIDMO_ORB_DRAWS: dir,
          WIDMO_HISTORY_SERIES: "1",
          ORB_FRAME: String(row.frame),
          WIDMO_TRACE: join(dir, "signals.f32"),
        },
        stdio: ["ignore", "ignore", "pipe"],
      });
      expect(
        readFileSync(join(dir, row.frame + ".ppm")).equals(
          readFileSync(join(job.reference, row.frame + ".ppm")),
        ),
      ).toBe(true);
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const url = "http://127.0.0.1:" + server.address().port;
      const results = {};
      for (const matched of [false, true]) {
        const page = await browser.newPage({
          viewport: { width: 960, height: 640 },
          deviceScaleFactor: 1,
        });
        await page.addInitScript(observeGpu);
        await page.goto(process.env.WIDMO_PREVIEW + "/?probe&clock=manual");
        await expect(page.getByRole("status")).toHaveText("Ready");
        await page.addStyleTag({
          content: "canvas{position:fixed;left:0;top:0;width:640px;height:400px}",
        });
        await page.evaluate(
          async ({ matched, url }) => {
            const load = async (frame, stage) => {
              const r = await fetch(url + "/" + frame + "-" + stage + ".rgba");
              if (!r.ok) throw Error("Missing " + frame + " " + stage);
              const bytes = new Uint8Array(await r.arrayBuffer());
              if (bytes.length !== 640 * 400 * 4) throw Error("Wrong attachment size");
              return bytes;
            };
            window.singleTrace = {
              series: true,
              draws: {},
              load,
              history: matched ? await load(1, "previous") : undefined,
            };
          },
          { matched, url },
        );
        await page.getByLabel("MilkDrop preset").setInputFiles(job.file);
        await expect(page.getByRole("status")).toHaveText("Loaded " + job.name + ".milk");
        expect(await page.evaluate(() => window.widmoProbe.stats.fallback)).toBe(false);
        const series = await page.evaluate(
          async ({ matched, last }) => {
            const probe = window.singleTrace,
              rows = [];
            for (let frame = 1; frame <= last; frame++) {
              const previous = await probe.load(frame, "previous");
              if (frame > 1) {
                probe.draws = {};
                if (matched) probe.history = previous;
                window.widmoGraph.step();
              }
              if (window.widmoGraph.stats().tick !== frame) throw Error("Frame drift at " + frame);
              const values = {};
              for (const key of ["previous", "motion", "warp", "precomp"]) {
                if (!probe.draws[key]) {
                  if (key === "motion") continue;
                  throw Error("Missing stage " + key);
                }
                const [a, b] = await Promise.all([
                  probe.draws[key](),
                  key === "previous"
                    ? previous
                    : key === "motion" && frame === 1
                      ? previous
                      : probe.load(frame, key === "precomp" ? "border" : key),
                ]);
                let sum = 0,
                  over16 = 0,
                  max = 0,
                  alpha = 0,
                  different = 0;
                for (let i = 0; i < a.length; i += 4) {
                  const r = Math.abs(a[i] - b[i]),
                    g = Math.abs(a[i + 1] - b[i + 1]),
                    blue = Math.abs(a[i + 2] - b[i + 2]),
                    peak = Math.max(r, g, blue);
                  sum += r + g + blue;
                  if (peak > 16) over16++;
                  if (peak) different++;
                  if (a[i + 3] !== b[i + 3]) alpha++;
                  max = Math.max(max, peak);
                }
                values[key] = [sum, over16, max, alpha, different];
              }
              if (matched && (values.previous[0] || values.previous[3]))
                throw Error("Unequal incoming RGBA at " + frame);
              rows.push(values);
            }
            return rows;
          },
          { matched, last: row.frame },
        );
        const displayed = compare(
          PNG.sync.read(await page.locator("canvas").screenshot()),
          PNG.sync.read(readFileSync(join(job.reference, row.frame + ".png"))),
          "rgb",
        );
        if (!matched) {
          const reference = process.env.WIDMO_EXPECTED_CORPUS
            ? JSON.parse(readFileSync(process.env.WIDMO_EXPECTED_CORPUS)).rows.find(
                (r) => r.sha256 === job.sha256,
              ).frames[String(row.frame)]
            : row.metrics.control;
          expect(displayed).toEqual(reference);
        }
        results[matched ? "matched" : "ordinary"] = { series, displayed };
        await page.close();
      }
      writeFileSync(
        join(output, row.sha256 + ".json"),
        JSON.stringify({ name: row.name, sha256: row.sha256, frame: row.frame, ...results }),
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });
