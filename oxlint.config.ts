import { effectUiStrictRules, recommended } from "@opsydyn/oxlint-effect";
import { defineConfig } from "oxlint";

// The Effect rules from @opsydyn/oxlint-effect, with its strict rules for Effect UI.
// Importing a rule's name here keeps it at the severity the preset gives it.
export default defineConfig({
  plugins: ["typescript"],
  jsPlugins: [...recommended.jsPlugins],
  ignorePatterns: ["**/dist/**", "**/node_modules/**", "**/.astro/**"],
  rules: {
    ...recommended.rules,
    ...effectUiStrictRules,

    // Adoption backlog. These rules had findings when the preset was adopted on
    // 1 December 2026, so they start off; the other 96 are enforced. The number is the
    // count of findings then. Remove a line once its findings are fixed.
    "linteffect/no-ternary": "off", // 254
    "linteffect/no-if-statement": "off", // 130
    "linteffect/no-magic-domain-string": "off", // 118
    "linteffect/prefer-extracted-concept": "off", // 111
    "linteffect/no-return-in-arrow": "off", // 68
    "linteffect/no-string-sentinel-const": "off", // 25
    "linteffect/no-call-tower": "off", // 21
    "linteffect/no-try-catch": "off", // 18
    "linteffect/no-clever-effect-expression": "off", // 15
    "linteffect/no-naked-object-state-update": "off", // 9
    "linteffect/no-switch-statement": "off", // 8
    "linteffect/no-nested-effect-call": "off", // 7
    "linteffect/no-effect-wrapper-alias": "off", // 6
    "linteffect/no-effect-never": "off", // 6
    "linteffect/no-adhoc-domain-error": "off", // 6
    "linteffect/no-run-effect-outside-boundary": "off", // 4
    "linteffect/no-hidden-effect-execution": "off", // 4
    "linteffect/no-inline-layer-provide-in-program": "off", // 4
    "linteffect/no-inline-runtime-provide": "off", // 4
    "linteffect/no-domain-logic-in-conditional": "off", // 3
    "linteffect/warn-effect-sync-wrapper": "off", // 2
    "linteffect/no-iife-wrapper": "off", // 1
    "linteffect/no-return-null": "off", // 1
    "linteffect/no-try-catch-in-effect-logic": "off", // 1
    "linteffect/no-boundary-try-catch-without-effect-map": "off", // 1
  },
  overrides: [
    {
      // Build and check scripts run on Node or Bun, not in a page.
      files: [
        "**/*.config.ts",
        "**/pack-check.ts",
        "**/declarations.ts",
        "apps/playground/pleat.ts",
        "apps/playground/browser/**",
      ],
      rules: {
        "linteffect/no-node-platform-in-shared-code": "off",
        "linteffect/no-process-env-direct-read": "off",
      },
    },
  ],
});
