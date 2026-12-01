// The sources import each other as `./name.ts`, which the workspace reads directly. A
// published declaration has to name the file a consumer will find, so each of those
// becomes `./name.js`, which TypeScript resolves to the declaration beside it.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, "dist");
for (const name of readdirSync(dist).filter((file) => file.endsWith(".d.ts"))) {
  const file = join(dist, name);
  const text = readFileSync(file, "utf8");
  const rewritten = text.replace(/(from\s+"\.\/[^"]+)\.ts"/g, '$1.js"');
  if (rewritten !== text) writeFileSync(file, rewritten);
}
