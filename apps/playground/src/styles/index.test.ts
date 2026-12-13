import { expect, it } from "vitest";
import { stylesheet } from "./index";

// The page supplies layout and skin overrides for library components. If the
// rules drop back into pleat.globals, the components' atoms take priority.
it("puts page rules above component atoms and keeps them out of the browser registry", () => {
  expect(stylesheet).toMatch(/^@layer pleat, mleko;\s*@layer mleko\s*\{/);
  expect(stylesheet).toContain("#skin-toggle:focus-visible");
  expect(stylesheet).toContain("@media (forced-colors: active)");
  expect(stylesheet).toContain("@layer pleat.atoms{}");
});
