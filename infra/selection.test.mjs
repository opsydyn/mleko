import { test } from "node:test";
import assert from "node:assert/strict";
import { hostedChecks, select } from "./affected.mjs";
const all = ["mleko", "showcase", "promo"];
for (const [file, expected] of [
  ["README.md", []],
  ["infra/mleko/worker.ts", ["mleko"]],
  ["apps/social/Head.astro", ["showcase", "promo"]],
  ["verification/social/check.mjs", []],
  ["apps/playground/browser/dj-mode.spec.ts", []],
  ["apps/showcase/README.md", []],
  ["apps/promo/src/site.ts", ["promo"]],
  ["apps/playground/src/main.ts", ["mleko"]],
  ["apps/showcase/src/pages/index.astro", ["showcase"]],
  ["packages/effect-knobs/src/button.ts", all],
  ["packages/effect-knobs/src/button.test.ts", []],
  ["infra/deploy.ts", []],
  ["infra/showcase/alchemy.run.ts", ["showcase"]],
  ["packages/night-current/score.py", []],
  ["packages/opensubsonic-effect/src/index.ts", []],
  ["verification/reference/signals.f32", ["mleko"]],
  ["bun.lock", all],
]) {
  test("dry run: " + file, () => assert.deepEqual(select([file]).stacks, expected));
}
test("a rename across apps checks both owners", () => {
  assert.deepEqual(select(["apps/showcase/src/old.ts", "apps/promo/src/new.ts"]).stacks, [
    "showcase",
    "promo",
  ]);
});
test("an earlier failed deploy stays pending on a documentation push", () => {
  const plan = select(["README.md"], { promo: ["apps/promo/src/site.ts", "README.md"] });
  assert.deepEqual(plan.stacks, ["promo"]);
  assert.ok(plan.checks.includes("promo:browser"));
  assert.ok(plan.checks.includes("promo-infra:typecheck"));
  assert.ok(plan.checks.includes("promo:test"));
  assert.ok(plan.checks.includes("root:lint"));
  assert.ok(!plan.checks.includes("playground:gpu"));
});
test("a browser spec reruns its suite without selecting a deployment", () => {
  const plan = select(["apps/promo/browser/desk.spec.ts"]);
  assert.ok(plan.checks.includes("promo:browser"));
  assert.ok(!plan.checks.includes("promo:test"));
  assert.deepEqual(plan.stacks, []);
});

test("CI definition changes require a full check, without deploying", () => {
  const plan = select([".github/workflows/ci.yml"]);
  assert.ok(plan.checks.includes(":test"));
  assert.ok(plan.checks.includes("root:matrix"));
  assert.deepEqual(plan.stacks, []);
});
test("an identical baseline or empty range never triggers work", () => {
  assert.deepEqual(select([]), { checks: [], stacks: [] });
  assert.deepEqual(select(["apps/promo/src/site.ts"], { promo: [] }).stacks, []);
});

test("the hosted smoke suite never replaces local hardware qualification", () => {
  const { checks } = select(["apps/playground/src/main.ts"]);
  assert.ok(hostedChecks(checks).includes("playground:smoke"));
  assert.ok(!hostedChecks(checks).includes("playground:gpu"));
  assert.ok(checks.includes("playground:gpu"));
});
