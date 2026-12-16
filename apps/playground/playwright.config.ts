import { defineConfig } from "@playwright/test";
import { Option } from "effect";
import { testPort } from "../test-port.ts";

const port = testPort("MLEKO_PLAYGROUND_TEST_PORT");
const local = `http://127.0.0.1:${port}`;
// MLEKO_URL runs the suite against a deployed Mleko, as Alchemy built it (infra/README.md).
// Without it, the suite serves the local build with vite preview.
const deployed = Option.filter(
  Option.fromUndefinedOr(process.env.MLEKO_URL),
  (url) => url.length > 0,
);

export default defineConfig({
  testDir: "./browser",
  workers: 1,
  // How long an expectation waits for the page to come to what is expected. The suite runs
  // beside builds and unit tests in the gate, where the page is slow to be given its turn;
  // five seconds failed tests that were not wrong. A test that passes takes no longer for it.
  expect: { timeout: 15_000 },
  use: {
    channel: "chrome",
    video: { mode: "on", size: { width: 960, height: 640 } },
    baseURL: Option.getOrElse(deployed, () => local),
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
    launchOptions: { args: ["--enable-gpu"] },
  },
  ...Option.match(deployed, {
    onNone: () => ({
      webServer: {
        command: `bun run preview --host 127.0.0.1 --port ${port} --strictPort`,
        cwd: "../..",
        url: local,
        reuseExistingServer: false,
      },
    }),
    onSome: () => ({}),
  }),
});
