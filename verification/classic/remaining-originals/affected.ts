// Compare shader text and pass descriptors for all previously rendering originals.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { importMilk } from "../../../packages/widmo/src/import-milk";
const [pack, baseline, checkout] = process.argv.slice(2);
const { importMilk: before } = await import(
  join(resolve(checkout!), "packages/widmo/src/import-milk.ts")
);
const changes: string[] = [];
const describe = (graph: ReturnType<typeof importMilk>) =>
  graph.kind === "graph"
    ? JSON.stringify(graph.scene.stages, (key, value) =>
        key === "imageUrl" && typeof value === "string" ? value.split("/").at(-1) : value,
      )
    : JSON.stringify(graph);
for (const row of JSON.parse(readFileSync(baseline!, "utf8")).rows) {
  if (!row.import) continue;
  const text = readFileSync(join(pack!, row.name), "utf8");
  if (describe(before(text)) !== describe(importMilk(text))) changes.push(row.name);
}
console.log(JSON.stringify(changes, null, 2));
