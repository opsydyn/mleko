// Keep keyboard traversal in visual order when a grid rearranges the controls.
// Pleat's pinned csstype 3.2.3 predates this property. Share just this literal
// until the library types it, keeping all other declarations checked normally.
export const gridReadingOrder = { readingFlow: "grid-rows" } as const;
