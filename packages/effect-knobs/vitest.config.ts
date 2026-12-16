import { defineConfig } from "vitest/config";

import { sources, testTimeout } from "../../apps/playground/pleat.ts";

// The library's own tests, run from the library. The workspace runs the same files
// through its one config; this one is for tools that work a package at a time.
export default defineConfig({
  resolve: { alias: sources },
  test: { include: ["src/**/*.test.ts"], testTimeout },
});
