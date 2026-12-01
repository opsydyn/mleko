import { defineConfig } from "astro/config";
import { pleatSources } from "../playground/pleat.ts";

export default defineConfig({
  // Controls mount in the browser; pages themselves are static.
  output: "static",
  devToolbar: { enabled: false },
  vite: { resolve: { alias: pleatSources } },
});
