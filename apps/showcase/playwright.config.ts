import { defineConfig } from "@playwright/test";

const local = "http://127.0.0.1:48763";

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
    command: "bunx vite preview --outDir dist --host 127.0.0.1 --port 48763 --strictPort",
    url: local,
    reuseExistingServer: false,
  },
});
