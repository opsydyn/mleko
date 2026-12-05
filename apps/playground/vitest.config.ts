import { defineConfig } from "vitest/config";
import { sources } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: sources },
  test: {
    include: ["packages/**/*.test.ts", "apps/playground/**/*.test.ts", "infra/*.test.ts"],
  },
});
