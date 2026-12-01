import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./browser",
  workers: 1,
  use: {
    channel: "chrome",
    video: { mode: "on", size: { width: 960, height: 640 } },
    baseURL: "http://127.0.0.1:48761",
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
    launchOptions: { args: ["--enable-gpu"] },
  },
  webServer: {
    command: "bun run preview --host 127.0.0.1 --port 48761 --strictPort",
    cwd: "../..",
    url: "http://127.0.0.1:48761",
    reuseExistingServer: false,
  },
});
