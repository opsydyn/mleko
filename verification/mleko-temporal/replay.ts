import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createFramePacing } from "../../packages/webgpu/src/frame-pacing";

// Feed both recorded timelines to the production decision function. The first two
// callbacks are less than 0.1 ms apart, so only the first should submit.
for (const name of ["before-8", "before-17", "after-8", "after-17"]) {
  const trace: { callbacks: number[]; submits: number[] } = JSON.parse(
    readFileSync(new URL("./" + name + ".json", import.meta.url), "utf8"),
  );
  const pacing = createFramePacing();
  const accepted = trace.callbacks.filter((time) => pacing.due(time));
  assert.deepEqual(accepted, [trace.callbacks[0], ...trace.callbacks.slice(2)]);
  if (name.startsWith("after")) assert.deepEqual(accepted, trace.submits);
  const longest = Math.max(...accepted.slice(1).map((time, i) => time - accepted[i]!));
  assert.ok(longest < 17);
  console.log(name, accepted.length, longest.toFixed(1));
}
