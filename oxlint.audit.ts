import { allRules } from "@opsydyn/oxlint-effect";
import { defineConfig } from "oxlint";
import base from "./oxlint.config.ts";

// Diagnostic only. Preserve generated-file exclusions but measure every exception.
export default defineConfig({
  ...base,
  rules: allRules,
  overrides: [],
});
