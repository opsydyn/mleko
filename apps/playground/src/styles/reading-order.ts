import type { Declarations } from "@pleat/core";

// Keep keyboard traversal in visual order when a grid rearranges the controls.
// Pleat's pinned csstype 3.2.3 predates this property. Share just this literal
// until the library types it, keeping all other declarations checked normally.
export const gridReadingOrder: Declarations & { readonly readingFlow: "grid-rows" } = {
  readingFlow: "grid-rows",
};
