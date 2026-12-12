# First Light on a retained Effect UI render graph

Accepted for the standalone comparison milestone, 2026-12-01.

Mleko owns its source, Bun lockfile, pinned Effect UI snapshot and verification data. The M0 host came from the AMP808 experiment. The snapshot is archived upstream. A production dependency upgrade or maintained fork needs a fresh decision.

Use a scoped generic WebGPU session with declarative pass nodes, staged writes into a history texture, an independent presentation pass and fixed 60 Hz logical ticks. The view describes pass identity, shaders, blend order and attachment use. Frame-local uniforms and bounded signal storage are separate from Elm messages. Audio owns stereo analysis. The authored composition owns mode 7, warp, colour and borders. Keep the triangle as the non-musical regression fixture.

Use projectM 4.1.3 exclusively in a separate native verification executable. Pin the clock and preset hue offsets there. Feed both engines 800 stereo frames per tick at 48 kHz. Retain intermediate signals and compare frame 1, 30, 60, 90 and 120 pixels, including active interior regions. Test wrong-history, channel-swap and frozen-bass controls. Exercise resize, pause/resume and real browser timing at 1080p. A successful render alone does not establish parity.

An embedded reference runtime would remove the independent implementation. A general MilkDrop parser would broaden the acceptance target beyond this single authored composition.


## Public host contract and maintenance

The archived upstream package remains pinned at `9a74c8278e18ceea2ef0aa153d1b78fb69a8694a` with Effect 4.1.6. Its original MIT distribution and SHA-256 manifest live under `vendor/effect-ui/`. The Bun lockfile pins the transitive graph. Revisit ownership before changing Effect versions or shipping an upstream fix. A maintained fork would need an owner and the same browser acceptance run. [Upstream archive](https://github.com/Effect-TS/ui)

The browser, native and OpenTUI backends implement the public renderer operations for their own node types. Canvas Art mounts a 2D drawing surface in the HTML host. Mleko defines its GPU vocabulary with `View.Vocabulary` and `Component.withElements`. The public reconciler owns keyed sibling matching, moves, property patches and synchronous commit. Mleko retains the resulting node order. A scoped render session owns buffers, textures, pipeline handles and the frame callback. The separate HTML root emits transport actions. [Renderer](https://github.com/Effect-TS/ui/blob/9a74c8278e18ceea2ef0aa153d1b78fb69a8694a/packages/ui/src/Renderer.ts) · [View](https://github.com/Effect-TS/ui/blob/9a74c8278e18ceea2ef0aa153d1b78fb69a8694a/packages/ui/src/View.ts) · [Canvas Art](https://github.com/Effect-TS/ui/tree/9a74c8278e18ceea2ef0aa153d1b78fb69a8694a/examples/canvas-art)

First Light uses a 32 × 24 warp mesh, two additive line strips with four offsets each, a border and centre overlay, and a final presentation pass. Two RGBA8 targets alternate previous-frame and current-frame roles after submission. The presentation pass samples the current frame, while the next tick reads the pre-presentation history. The graph validates dependencies and gives passes that read no texture a bind group containing only buffers.
