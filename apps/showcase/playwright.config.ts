import { defineConfig } from "@playwright/test";
import { testPort } from "../test-port.ts";

const port = testPort("MLEKO_SHOWCASE_TEST_PORT");
const local = `http://127.0.0.1:${port}`;

// The built showcase, served by vite preview and driven in installed Chrome.
export default defineConfig({
  testDir: "./browser",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: local,
    viewport: { width: 1400, height: 1100 },
    deviceScaleFactor: 1,
  },
  webServer: {
    // astro preview puts itself in the background when no terminal is attached, so the
    // built folder is served by vite preview, which stays in front.
    command: `bunx vite preview --outDir dist --host 127.0.0.1 --port ${port} --strictPort`,
    url: local,
    reuseExistingServer: false,
  },
});
