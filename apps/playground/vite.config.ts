import { defineConfig } from "vite";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import { sources } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: sources },
  plugins: [vanillaExtractPlugin()],
});
