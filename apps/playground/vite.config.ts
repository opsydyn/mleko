import { defineConfig } from "vite";
import { sources } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: sources },
});
