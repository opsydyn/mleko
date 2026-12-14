import { defineConfig } from "astro/config";
import { sources } from "../playground/pleat.ts";

export default defineConfig({
  // Controls mount in the browser; pages themselves are static.
  site: "https://effect-knobs.opsydyn.xyz",
  output: "static",
  devToolbar: { enabled: false },
  vite: { resolve: { alias: sources } },
});
