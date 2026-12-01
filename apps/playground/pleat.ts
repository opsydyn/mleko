import { fileURLToPath } from "node:url";

// The vendored Pleat tarballs ship TypeScript sources only.
const source = (path: string) =>
  fileURLToPath(new URL(`../../node_modules/@pleat/${path}`, import.meta.url));
const pleatSources = {
  "@pleat/core": source("core/src/index.ts"),
  "@pleat/ui": source("ui/src/index.ts"),
};

// Inside the workspace effect-knobs is read from source too, so an edit needs no build.
export const sources = {
  ...pleatSources,
  "@opsydyn/effect-knobs": fileURLToPath(
    new URL("../../packages/effect-knobs/src/index.ts", import.meta.url),
  ),
};
