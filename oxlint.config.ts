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

    // Adoption backlog. These rules had findings when the preset was adopted on
    // 1 December 2026, so they start off; the other 96 are enforced. The number is the
    // count of findings still open. The library enforces five of them already, in the
    // first override below. Remove a line once its findings are fixed everywhere.
    "linteffect/no-ternary": "off", // 55
    "linteffect/no-if-statement": "off", // 75
    "linteffect/no-magic-domain-string": "off", // 47
    "linteffect/prefer-extracted-concept": "off", // 107
    "linteffect/no-return-in-arrow": "off", // 54
    "linteffect/no-string-sentinel-const": "off", // 25
    "linteffect/no-call-tower": "off", // 7
    "linteffect/no-try-catch": "off", // 11
    "linteffect/no-clever-effect-expression": "off", // 15
    "linteffect/no-naked-object-state-update": "off", // 9
    "linteffect/no-switch-statement": "off", // 2
    "linteffect/no-nested-effect-call": "off", // 2
    "linteffect/no-effect-wrapper-alias": "off", // 6
    "linteffect/no-effect-never": "off", // 3
    "linteffect/no-adhoc-domain-error": "off", // 6
    "linteffect/no-run-effect-outside-boundary": "off", // 0
    "linteffect/no-hidden-effect-execution": "off", // 0
    "linteffect/no-inline-layer-provide-in-program": "off", // 4
    "linteffect/no-inline-runtime-provide": "off", // 4
    "linteffect/no-domain-logic-in-conditional": "off", // 3
    "linteffect/warn-effect-sync-wrapper": "off", // 2
    "linteffect/no-iife-wrapper": "off", // 1
    "linteffect/no-return-null": "off", // 1
    "linteffect/no-try-catch-in-effect-logic": "off", // 0
    "linteffect/no-boundary-try-catch-without-effect-map": "off", // 0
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
        "infra/**",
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
