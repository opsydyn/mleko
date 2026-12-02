import { fileURLToPath } from "node:url";
import { build } from "vite";
import { expect, it } from "vitest";

it("bundles the platter worklet without any runtime dependencies", async () => {
  const bundle = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("./platter-processor.ts", import.meta.url)),
        formats: ["es"],
        fileName: "platter",
      },
      minify: true,
    },
  });
  const [result] = Array.isArray(bundle) ? bundle : [bundle];
  if (!result || !("output" in result)) throw new Error("Expected a worklet build");
  const chunks = result.output.filter((item) => item.type === "chunk");
  expect(chunks).toHaveLength(1);
  const chunk = chunks[0]!;
  expect(Object.keys(chunk.modules).filter((name) => name.includes("/node_modules/"))).toEqual([]);
  expect(chunk.imports).toEqual([]);
  expect(Buffer.byteLength(chunk.code)).toBeLessThan(4096);
});
