import { defineConfig } from "vitest/config";
import { pleatSources } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: pleatSources },
  test: { include: ["packages/**/*.test.ts", "apps/playground/**/*.test.ts"] },
});
