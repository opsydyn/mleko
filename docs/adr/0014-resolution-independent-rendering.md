# Resolution-independent rendering in Mleko

Proposed 12 December 2026 for an opt-in Player experiment. Extends [ADR-0012](0012-milkdrop-fidelity.md) and [ADR-0013](0013-enhanced-milkdrop-rendering.md).

## Context

In a 16:9 scene a one-pixel line covers half the fraction of the display at 4K that it covers at 1080p. A point covers a quarter. This changes the signal entering recursive shaders. Some presets also use texel offsets to drive feedback. Restoring stroke coverage alone cannot guarantee the same result after many frames.

## Decision

Use 1080p as the reference for waveform coverage in programmable Enhanced Player scenes. Select the experiment explicitly with `?profile=enhanced&scale=waves`. Keep Authentic, historical replay and ordinary Enhanced unchanged. Keep the optional display filter independent. Use the physical framebuffer short side so resizing, orientation and pixel density follow the actual render surface.

## Alternatives

A lower internal resolution loses detail and changes the meaning of shader coordinates. A global gain changes unrelated fills and highlights. Rewriting authored texture offsets changes the interpretation of the preset. Test the waveform contribution in isolation first. Preserve authored draw order and native framebuffer orientation.
