import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { unpack } from "./archive.mjs";
import { relay } from "./metrics.mjs";

const checks = ["root:typecheck", "root:lint", "effect-knobs:test", "playground:test"];

function addArchive(cwd, app) {
  const file = join(cwd, "apps", app, "moon.yml");
  const yaml = readFileSync(file, "utf8");
  const stanza = yaml.match(/^  build:\n(?:    .*\n)+/m)?.[0];
  assert(
    stanza?.includes('outputs: ["dist/**/*"]') && stanza.includes("script: "),
    "Unexpected build declaration for " + app,
  );
  const packed = stanza
    .replace("  build:", "  pilot-pack:")
    .replace(/script: (.*)/, "script: $1 && node ../../tools/moon-cache/archive.mjs")
    .replace('"dist/**/*"', '"pilot-assets.gz"')
    .replace("inputs: [", 'inputs: ["/tools/moon-cache/archive.mjs", ');
  writeFileSync(file, yaml.replace(stanza, stanza + packed));
}

async function run(cwd, targets, env, mode, packed) {
  const start = performance.now();
  const { stdout, stderr } = await promisify(execFile)("bun", ["run", "moon", "run", ...targets], {
    cwd,
    env,
    timeout: 300000,
    maxBuffer: 8 * 1024 * 1024,
  }).catch((error) => {
    // Discard subprocess logs, including any accidental secret output.
    throw new Error(
      "Moon failed during " + mode + " " + targets.join(",") + " (exit " + error.code + ")",
    );
  });
  const log = stdout + stderr;
  const hits = Array.from(log.matchAll(/([\w-]+:[\w-]+) \(cached( from remote)?,/g));
  for (const target of targets) assert(log.includes(target + " ("), "Missing " + target);
  assert.deepEqual(
    hits.map((hit) => hit[1]).sort(),
    mode === "restore" ? [...targets].sort() : [],
    mode,
  );
  assert(
    hits.every((hit) => hit[2]),
    "Unexpected local hit",
  );
  if (packed && mode === "restore") {
    const dir = join(cwd, "apps", targets[0].split(":")[0]);
    unpack(readFileSync(join(dir, "pilot-assets.gz")), join(dir, "dist"));
  }
  return Math.round(performance.now() - start);
}

export async function compare({ host, read, write, apps, env, checkout, manifest, diagnostics }) {
  const root = mkdtempSync(join(tmpdir(), "moon-compare-"));
  const nonce = randomUUID();
  const clients = [];
  try {
    const reverse = process.argv.includes("--reverse");
    const modes = reverse ? ["publish", "local", "restore"] : ["local", "publish", "restore"];
    const clones = [];
    for (const mode of modes) {
      const writer = mode === "publish";
      const secret = writer ? write : read;
      const client = diagnostics && mode !== "local" ? await relay(host, secret, writer) : null;
      if (client) clients.push(client);
      const cwd = checkout(
        root,
        mode,
        nonce,
        mode === "local" ? undefined : (client?.host ?? host),
      );
      // Include the exact packer being tested even before the branch is committed.
      copyFileSync(
        new URL("archive.mjs", import.meta.url),
        join(cwd, "tools/moon-cache/archive.mjs"),
      );
      for (const app of apps) addArchive(cwd, app);
      const child = { ...env, MOON_CONCURRENCY: "3" };
      if (mode !== "restore") child.CI = "true";
      if (mode !== "local") child.MOON_REMOTE_CACHE_TOKEN = client?.token ?? secret;
      clones.push({ mode, cwd, client, child });
    }
    const clean = new Map();
    const results = [];
    for (const targets of [
      checks,
      ...apps.flatMap((app) => {
        const pair = [[app + ":build"], [app + ":pilot-pack"]];
        return reverse ? pair.reverse() : pair;
      }),
    ]) {
      const packed = targets[0].endsWith(":pilot-pack");
      const app = targets === checks ? null : targets[0].split(":")[0];
      let original;
      const times = {};
      for (const { mode, cwd, client, child } of clones) {
        // Only remove generated outputs inside these isolated clones.
        if (app) rmSync(join(cwd, "apps", app, "dist"), { recursive: true, force: true });
        const ms = await run(cwd, targets, child, mode, packed);
        times[mode] = ms;
        const stats = client?.report(ms);
        console.log(JSON.stringify({ targets, mode, ms, stats }));
        if (stats) {
          assert.equal(stats.failures, 0);
          assert(mode === "publish" ? stats.puts > 0 : stats.puts === 0);
        }
        if (app && mode !== "local") {
          const files = manifest(cwd, [app]);
          if (mode === "publish") original = files;
          else assert.deepEqual(files, original);
        }
      }
      // Packaging must pay for itself against the original build without a cache.
      if (!packed) clean.set(app, times.local);
      results.push({ targets, times, app });
    }
    for (const { targets, times, app } of results) {
      const baseline = clean.get(app);
      const cost = times.publish - baseline;
      const saving = baseline - times.restore;
      console.log(
        JSON.stringify({
          targets,
          baselineMs: baseline,
          overheadMs: cost,
          savingMs: saving,
          breakEven: saving <= 0 || cost < 0 ? null : cost / (cost + saving),
        }),
      );
    }
    const reader = clones.find((clone) => clone.mode === "restore");
    writeFileSync(join(reader.cwd, "pilot-input.txt"), randomUUID());
    const invalidated = await run(reader.cwd, checks, reader.child, "invalidate", false);
    console.log(JSON.stringify({ targets: checks, mode: "invalidate", ms: invalidated }));
  } finally {
    for (const client of clients) client.close();
    rmSync(root, { recursive: true, force: true });
  }
}
