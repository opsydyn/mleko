import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { splitChecks, trustedPush } from "./verification-cache.mjs";
import { hostedChecks, select } from "./affected.mjs";

const graph = JSON.parse(
  execFileSync("node_modules/.bin/moon", ["query", "tasks", "--cache", "read"], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }),
).tasks;
const allowed = ["effect-knobs:test", "playground:test", "root:lint", "root:typecheck"];
test("only a protected push to the original main may use the writer", () => {
  const env = {
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REF_PROTECTED: "true",
    GITHUB_REPOSITORY: "opsydyn/mleko",
  };
  assert(trustedPush(env));
  for (const key of Object.keys(env)) assert(!trustedPush({ ...env, [key]: "other" }));
});
test("the full gate keeps every other test, build and browser task local", () => {
  const checks = hostedChecks(select([".github/workflows/ci.yml"]).checks);
  const { remote, local } = splitChecks(checks, graph);
  assert.deepEqual(remote.sort(), allowed);
  assert(local.includes("playground:smoke"));
  assert(local.includes("showcase:browser"));
  assert(local.includes("promo:browser"));
  assert(!local.includes(":test"));
  assert(!local.some((check) => allowed.includes(check)));
  const expanded = Object.keys(graph)
    .filter((id) => graph[id].test)
    .map((id) => id + ":test");
  assert.deepEqual(
    new Set([...local, ...remote]),
    new Set([...checks.filter((c) => c !== ":test"), ...expanded]),
  );
});
test("only selected leaf tasks qualify, even when builds are explicit", () => {
  const mixed = [
    "root:lint",
    "playground:build",
    "showcase:browser",
    "promo:build",
    "effect-knobs:pack-check",
  ];
  assert.deepEqual(splitChecks(mixed, graph), { remote: ["root:lint"], local: mixed.slice(1) });
  assert.deepEqual(splitChecks([], graph), { remote: [], local: [] });
  const withDependency = { root: { lint: { deps: [{ target: "promo:build" }] } } };
  assert.deepEqual(splitChecks(mixed, withDependency), { remote: [], local: mixed });
});

import { withRemote, cacheVerification } from "./verification-cache.mjs";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("remote configuration and credentials cannot spill into local tasks after failure", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "verification-scope-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "tasks"));
  const workspace = join(dir, "workspace.yml"),
    inputs = join(dir, "tasks/all.yml");
  writeFileSync(workspace, "projects: {}\n");
  writeFileSync(inputs, "implicitInputs:\n");
  const before = process.env.MOON_REMOTE_CACHE_TOKEN;
  assert.throws(
    () =>
      withRemote(
        "test-value",
        (env) => {
          assert.equal(env.MOON_REMOTE_CACHE_TOKEN, "test-value");
          const config = readFileSync(workspace, "utf8");
          assert.match(config, /instanceName: mleko-verification/);
          assert.match(config, /verifyIntegrity: true/);
          assert(!config.includes("test-value"));
          assert.match(readFileSync(inputs, "utf8"), /verification-cache.mjs/);
          throw new Error("failed verification");
        },
        dir,
      ),
    /failed verification/,
  );
  assert.equal(readFileSync(workspace, "utf8"), "projects: {}\n");
  assert.equal(readFileSync(inputs, "utf8"), "implicitInputs:\n");
  assert.equal(process.env.MOON_REMOTE_CACHE_TOKEN, before);
});
test("no secret preserves the original gate, including the wildcard", () => {
  const full = [":test", "root:lint", "promo:browser"];
  assert.deepEqual(cacheVerification(full, undefined), full);
  assert.deepEqual(cacheVerification(full, ""), full);
});
