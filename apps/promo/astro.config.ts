import effectUi from "@opsydyn/astro-effect-ui";
import { defineConfig } from "astro/config";

import { sources } from "../playground/pleat.ts";

export default defineConfig({
  // Every page is prerendered; the islands hydrate in the browser.
  site: "https://mleko.app",
  output: "static",
  devToolbar: { enabled: false },
  integrations: [
    effectUi({
      runtime: { server: "./src/effect-ui.server.ts", client: "./src/effect-ui.client.ts" },
    }),
  ],
  vite: { resolve: { alias: sources } },
});
