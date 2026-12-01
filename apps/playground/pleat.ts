import { fileURLToPath } from "node:url";

// The vendored Pleat tarballs ship TypeScript sources only.
const source = (path: string) =>
  fileURLToPath(new URL(`../../node_modules/@pleat/${path}`, import.meta.url));
export const pleatSources = {
  "@pleat/core": source("core/src/index.ts"),
  "@pleat/ui": source("ui/src/index.ts"),
};
