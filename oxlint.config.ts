import { effectUiStrictRules, recommended } from "@opsydyn/oxlint-effect";
import { defineConfig } from "oxlint";

// The Effect rules from @opsydyn/oxlint-effect, with its strict rules for Effect UI.
// Importing a rule's name here keeps it at the severity the preset gives it.
export default defineConfig({
  plugins: ["typescript"],
  jsPlugins: [...recommended.jsPlugins],
  ignorePatterns: [
    "**/dist/**",
    "**/node_modules/**",
    "**/.astro/**",
    "packages/opensubsonic-effect/src/generated/**",
  ],
  rules: {
    ...recommended.rules,
    ...effectUiStrictRules,

    // Workspace exceptions to the presets. Keep the narrower rules below in force
    // while bringing the remaining code into compliance. See the root README.
    "linteffect/no-ternary": "off",
    "linteffect/no-if-statement": "off",
    "linteffect/no-magic-domain-string": "off",
    "linteffect/prefer-extracted-concept": "off",
    "linteffect/no-return-in-arrow": "off",
    "linteffect/no-string-sentinel-const": "off",
    "linteffect/no-call-tower": "off",
    "linteffect/no-try-catch": "off",
    "linteffect/no-clever-effect-expression": "off",
    "linteffect/no-naked-object-state-update": "off",
    "linteffect/no-switch-statement": "off",
    "linteffect/no-nested-effect-call": "off",
    "linteffect/no-effect-wrapper-alias": "off",
    "linteffect/no-effect-never": "off",
    "linteffect/no-adhoc-domain-error": "off",
    "linteffect/no-run-effect-outside-boundary": "off",
    "linteffect/no-hidden-effect-execution": "off",
    "linteffect/no-inline-layer-provide-in-program": "off",
    "linteffect/no-inline-runtime-provide": "off",
    "linteffect/no-domain-logic-in-conditional": "off",
    "linteffect/warn-effect-sync-wrapper": "off",
    "linteffect/no-iife-wrapper": "off",
    "linteffect/no-return-null": "off",
  },
  overrides: [
    {
      // The library and its showcase decide by pattern matching all the way down: Match, Option and
      // Boolean.match in place of `if`, `switch` and the conditional operator.
      files: ["packages/effect-knobs/**", "apps/showcase/src/**", "apps/promo/src/**"],
      rules: {
        "linteffect/no-ternary": "error",
        "linteffect/no-if-statement": "error",
        "linteffect/no-switch-statement": "error",
        "linteffect/no-try-catch": "error",
        "linteffect/no-call-tower": "error",
      },
    },
    {
      // Build and check scripts run on Node or Bun, not in a page.
      files: [
        "**/*.config.ts",
        "**/pack-check.ts",
        "**/declarations.ts",
        "apps/playground/pleat.ts",
        "apps/playground/browser/**",
        "apps/promo/browser/**",
        "verification/pleat/compare.mjs",
        "infra/**",
        // The importer is a command run on the owner's machine. Its plan is not: that stays
        // free of a disk and a network, for a page to use.
        "packages/import/src/read.ts",
        "packages/import/src/read.test.ts",
        "packages/import/src/send.ts",
        "packages/import/src/cli.ts",
        "packages/import/import.check.mjs",
      ],
      rules: {
        "linteffect/no-node-platform-in-shared-code": "off",
        "linteffect/no-process-env-direct-read": "off",
        // A script cleans up after itself in `finally`.
        "linteffect/no-try-catch": "off",
      },
    },
  ],
});
