import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const host = "https://mleko-cache-buildcacheworker-pilot-pyqml3qbkwsqkclb.opsydyn.workers.dev";
const read = process.env.MOON_CACHE_READ_TOKEN;
const write = process.env.MOON_CACHE_WRITE_TOKEN;
assert(read && write && read !== write, "Two distinct pilot credentials required");
// The affected-task selector spawns Moon with the inherited environment.
delete process.env.MOON_CACHE_READ_TOKEN;
delete process.env.MOON_CACHE_WRITE_TOKEN;
const src = resolve(import.meta.dirname, "../..");
const apps = ["playground", "showcase", "promo"];
const { HOME, PATH, TMPDIR } = process.env;
const env = { HOME, PATH, TMPDIR, ASTRO_TELEMETRY_DISABLED: "1" };

async function probe(path, token, expected, method = "GET") {
  const response = await fetch(host + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  assert.equal(response.status, expected, method + " " + path + " returned " + response.status);
}

function run(cwd, command, args, extra = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env: { ...env, ...extra },
    encoding: "utf8",
    timeout: 180000,
  });
  // Never forward subprocess output from a credentialed build to Actions.
  assert.equal(result.status, 0, command + " " + args[0] + " failed in " + cwd);
  return result.stdout + result.stderr;
}

function checkout(root, name, nonce, endpoint) {
  const cwd = join(root, name);
  run(root, "git", ["clone", "--quiet", "--shared", src, cwd]);
  run(cwd, "bun", ["install", "--frozen-lockfile", "--ignore-scripts"]);
  // Force a new action key for each trial while keeping the checkouts identical.
  writeFileSync(join(cwd, "pilot-input.txt"), nonce);
  appendFileSync(join(cwd, ".moon/tasks/all.yml"), "  - '/pilot-input.txt'\n");
  if (endpoint)
    appendFileSync(
      join(cwd, ".moon/workspace.yml"),
      `
remote:
  api: http
  host: ${endpoint}
  auth:
    token: MOON_REMOTE_CACHE_TOKEN
  cache:
    instanceName: mleko
    localReadOnly: true
    verifyIntegrity: true
    retryCount: 1
`,
    );
  return cwd;
}

function manifest(cwd, selected) {
  const files = {};
  for (const app of selected) {
    const dir = join(cwd, "apps", app, "dist");
    const entries = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) =>
      entry.isFile(),
    );
    assert(entries.length > 0, app + " missing outputs");
    for (const file of entries) {
      const path = join(file.parentPath, file.name);
      files[path.slice(cwd.length)] = createHash("sha256").update(readFileSync(path)).digest("hex");
    }
  }
  return files;
}

function build(cwd, label, credentials, expected, selected = apps) {
  const start = performance.now();
  const log = run(
    cwd,
    "bun",
    ["run", "moon", "run", ...selected.map((app) => app + ":build")],
    credentials,
  );
  const ms = Math.round(performance.now() - start);
  const hits = Array.from(
    log.matchAll(/(playground|showcase|promo):build \(cached( from remote)?,/g),
  );
  console.log(
    label,
    ms,
    "ms",
    hits.length,
    "hits",
    hits.filter((match) => match[2]).length,
    "remote",
  );
  for (const app of selected) {
    assert(log.includes(app + ":build ("), "Missing build for " + app);
  }
  assert.deepEqual(
    hits.map((match) => match[1]).sort(),
    expected === "miss" ? [] : [...selected].sort(),
    label,
  );
  assert.equal(
    hits.filter((match) => match[2]).length,
    expected === "remote" ? selected.length : 0,
    label,
  );
  return manifest(cwd, selected);
}

await probe("/status", undefined, 401);
await probe("/status", read, 204);
await probe("/status", write, 204);
const key = "/cas/" + "0".repeat(64);
await probe("/mleko" + key, read, 403, "PUT");
await probe("/other" + key, read, 403);
console.log("Access checks passed");
const reader = { MOON_REMOTE_CACHE_TOKEN: read };
const writer = { CI: "true", MOON_REMOTE_CACHE_TOKEN: write };
if (process.argv.includes("--compare")) {
  const { compare } = await import("./compare.mjs");
  await compare({
    host,
    read,
    write,
    apps,
    env,
    checkout,
    manifest,
    diagnostics: process.argv.includes("--metrics"),
  });
} else if (process.argv.includes("--replay")) {
  await replay();
} else {
  runTrials();
}

function runTrials() {
  const trials = process.env.GITHUB_ACTIONS === "true" ? 3 : 1;
  for (let i = 1; i <= trials; i++) {
    const root = mkdtempSync(join(tmpdir(), "mleko-pilot-"));
    try {
      console.log("Trial", i);
      const nonce = randomUUID();
      const baseline = checkout(root, "baseline", nonce);
      build(baseline, "Uncached local", { CI: "true" }, "miss");
      const cold = checkout(root, "writer", nonce, host);
      const original = build(cold, "Cold writer", writer, "miss");
      assert.deepEqual(build(cold, "Warm local", writer, "local"), original);
      const fresh = checkout(root, "reader", nonce, host);
      assert.deepEqual(build(fresh, "Fresh reader", reader, "remote"), original);
      console.log(Object.keys(original).length, "files matched SHA-256");
      if (i === 1) {
        appendFileSync(join(fresh, "packages/effect-knobs/src/button.ts"), "\n// " + nonce + "\n");
        build(fresh, "Shared change", reader, "miss");
        build(checkout(root, "anonymous", nonce, host), "Anonymous", {}, "miss");
        build(checkout(root, "offline", nonce, "http://127.0.0.1:1"), "Offline", reader, "miss");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
}

// Single-input changes from one clean baseline, using the same selectors as CI.
// Every case has its own Moon store. Only the seed checkout can upload.
async function replay() {
  process.chdir(src);
  const { select, hostedChecks } = await import("../../infra/affected.mjs");
  const changes = [
    ["README.md", "skip"],
    [".github/workflows/ci.yml", "remote"],
    ["apps/showcase/browser/rack.spec.ts", "remote"],
    ["apps/playground/src/first-light.ts", "miss"],
    ["apps/showcase/src/stories.ts", "miss"],
    ["apps/promo/src/site.ts", "miss"],
    ["packages/effect-knobs/src/button.ts", "miss"],
    ["apps/promo/browser/desk.spec.ts", "remote"],
    ["packages/audio/src/band.ts", "miss"],
    ["apps/playground/browser/header.spec.ts", "remote"],
  ];
  const nonce = randomUUID();
  const originals = new Map();
  const totals = Object.fromEntries(apps.map((app) => [app, { hits: 0, builds: 0 }]));
  const root = mkdtempSync(join(tmpdir(), "mleko-replay-"));
  try {
    const local = checkout(root, "local", nonce);
    const seed = checkout(root, "seed", nonce, host);
    for (const app of apps) {
      build(local, app + " local", { CI: "true" }, "miss", [app]);
      originals.set(app, build(seed, app + " upload", writer, "miss", [app]));
    }
    for (const [file, expected] of changes) {
      const checks = hostedChecks(select([file]).checks);
      const selected = apps.filter((app) =>
        checks.includes(app + (app === "playground" ? ":smoke" : ":browser")),
      );
      assert.equal(selected.length === 0, expected === "skip", file);
      if (!selected.length) {
        console.log(file, "skipped");
        continue;
      }
      const cwd = checkout(root, "change", nonce, host);
      appendFileSync(join(cwd, file), file.endsWith(".yml") ? "\n# replay\n" : "\n// replay\n");
      const outputs = build(cwd, file, reader, expected, selected);
      if (expected === "remote")
        assert.deepEqual(outputs, Object.assign({}, ...selected.map((app) => originals.get(app))));
      for (const app of selected) {
        totals[app].builds++;
        if (expected === "remote") totals[app].hits++;
      }
      rmSync(cwd, { recursive: true, force: true });
    }
    console.log("Verified remote restores by app", JSON.stringify(totals));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
