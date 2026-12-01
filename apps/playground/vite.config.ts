import { defineConfig } from "vite";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import { pleatSources } from "./pleat.ts";
export default defineConfig({
  resolve: { alias: pleatSources },
  plugins: [vanillaExtractPlugin()],
});
