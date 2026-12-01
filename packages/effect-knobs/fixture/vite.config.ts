import { defineConfig } from "vite";

export default defineConfig({
  // Pleat ships TypeScript source only, behind this condition.
  resolve: { conditions: ["@pleat/source"] },
});
