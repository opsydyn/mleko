import { fileURLToPath } from "node:url";

// The vendored Pleat tarballs ship TypeScript sources only.
const source = (path: string) =>
  fileURLToPath(new URL(`../../node_modules/@pleat/${path}`, import.meta.url));
const pleatSources = {
  "@pleat/core": source("core/src/index.ts"),
  "@pleat/ui": source("ui/src/index.ts"),
};

/**
 * How long a unit test may run, in milliseconds. Tests here do real work: they
 * synthesise minutes of audio, find its tempo and check properties over many cases.
 * The gate runs them beside builds and browser tests, and CI on two cores, where a
 * test that takes two seconds alone has taken six to eight. Vitest's five seconds
 * failed five different tests in one day that way, none of them wrong. This still
 * catches a test that hangs.
 */
export const testTimeout = 30_000;

// Inside the workspace effect-knobs is read from source too, so an edit needs no build.
export const sources = {
  ...pleatSources,
  "@opsydyn/effect-knobs": fileURLToPath(
    new URL("../../packages/effect-knobs/src/index.ts", import.meta.url),
  ),
};
