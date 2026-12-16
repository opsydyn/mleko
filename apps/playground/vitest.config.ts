import { defineConfig } from "vitest/config";
import { sources, testTimeout } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: sources },
  test: {
    testTimeout,
    include: [
      "packages/**/*.test.ts",
      "apps/playground/**/*.test.ts",
      "apps/promo/src/**/*.test.ts",
      "apps/showcase/src/**/*.test.ts",
      "infra/*.test.ts",
      "infra/server/src/**/*.test.ts",
    ],
  },
});
