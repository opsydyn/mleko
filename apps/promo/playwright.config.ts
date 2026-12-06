import { defineConfig } from "@playwright/test";

const local = "http://127.0.0.1:48762";

// The built site, served by astro preview and driven in Chrome.
export default defineConfig({
  testDir: "./browser",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: local,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  },
  webServer: {
    // astro preview puts itself in the background when no terminal is attached, so the
    // built folder is served by vite preview, which stays in front.
    command: "bunx vite preview --outDir dist --host 127.0.0.1 --port 48762 --strictPort",
    url: local,
    reuseExistingServer: false,
  },
});
