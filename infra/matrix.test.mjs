import { test } from "node:test";
import assert from "node:assert/strict";
import { query } from "./affected.mjs";
import { readFileSync } from "node:fs";

const cases = [
  ["infra/mleko/worker.ts", ["playground"], ["app-infra:typecheck", "playground:gpu"]],
  ["apps/social/Head.astro", ["promo", "showcase"], ["promo:browser", "showcase:browser"]],
  ["verification/social/check.mjs", [], ["playground:gpu", "promo:browser", "showcase:browser"]],
  ["README.md", [], []],
  ["apps/promo/README.md", [], []],
  ["apps/promo/browser/desk.spec.ts", [], ["promo:browser"], ["promo:test"]],
  ["apps/playground/browser/dj-mode.spec.ts", [], ["playground:gpu"]],
  ["apps/playground/src/player-mode.test.ts", [], ["playground:test"], ["playground:gpu"]],
  ["apps/promo/src/site.ts", ["promo"], ["promo:browser"]],
  ["apps/showcase/src/pages/index.astro", ["showcase"], ["showcase:browser"]],
  ["apps/playground/src/main.ts", ["playground"], ["playground:gpu"]],
  ["packages/audio/src/fft-window.ts", ["playground"], ["audio:test", "mleko:test"]],
  [
    "packages/opensubsonic-effect/src/index.ts",
    [],
    ["opensubsonic-effect:test"],
    ["playground:gpu", "playground:test"],
  ],
  [
    "packages/effect-knobs/src/button.ts",
    ["playground", "promo", "showcase"],
    ["effect-knobs:pack-check"],
  ],
  [
    "packages/effect-knobs/src/button.test.ts",
    [],
    ["effect-knobs:test"],
    ["effect-knobs:pack-check"],
  ],
  ["apps/playground/pleat.ts", ["playground", "promo", "showcase"], []],
  ["vendor/pleat/new.tgz", ["playground", "promo", "showcase"], []],
  ["verification/reference/signals.f32", ["playground"], ["playground:gpu"]],
  ["verification/fixtures/init-clock.milk", ["playground"], ["playground:gpu"]],
  ["verification/fixtures/animated-invert.milk", [], ["playground:gpu"]],
  ["infra/mleko/alchemy.run.ts", [], ["app-infra:typecheck"]],
  ["bun.lock", ["playground", "promo", "showcase"], ["root:lint"]],
];
for (const [file, builds, required, excluded = []] of cases) {
  test(file, () => {
    const targets = query([file]);
    assert.deepEqual(
      ["playground", "promo", "showcase"].filter((id) => targets.includes(id + ":build")),
      builds,
    );
    if (file.endsWith(".md")) assert.deepEqual(targets, []);
    for (const target of required) assert.ok(targets.includes(target), target);
    for (const target of excluded) assert.ok(!targets.includes(target), target);
  });
}

test("external preset imports are covered by both Moon and Alchemy", () => {
  const stack = readFileSync("infra/mleko/alchemy.run.ts", "utf8");
  const sources = ["programs", "first-light", "dj-session", "rack-session"]
    .map((name) => readFileSync("apps/playground/src/" + name + ".ts", "utf8"))
    .join("\n");
  const files = new Set(
    [...sources.matchAll(/(verification\/(?:fixtures|reference)\/[^?"]+)\?/g)].map((m) => m[1]),
  );
  assert.ok(files.size >= 9);
  for (const file of files) {
    assert.ok(stack.includes('"../../' + file + '"'), file);
    assert.ok(query([file]).includes("playground:build"), file);
  }
});
