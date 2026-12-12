# Mleko Enhanced MilkDrop rendering

Accepted for an opt-in experiment on 12 December 2026. Extends [ADR-0012](0012-milkdrop-fidelity.md) and [ADR-0007](0007-gpu-packages-rework.md).

## Context

Recursive colour stored in an eight-bit normalised channel rounds at every write. An increment of 0.001 from black falls below half a code step and disappears. Keeping smaller changes across frames could recover subtle trails. It can also change the intended decay, saturation and motion of presets authored for eight-bit feedback. Mleko needs evidence of a visual benefit before changing normal playback.

## Decision

Keep Authentic as the Player default. Select Enhanced explicitly with `?profile=enhanced` when opening the Player. With the manual probe, select `?probe&clock=manual&profile=enhanced`. Keep bare probe replay on 4.1.3. Enhanced uses the Authentic interpreter, equations, analyser and clock. Enhanced changes feedback precision and bounds warp output. Removing the query and reloading restores the default.

- The Effect program in `apps/playground/src/first-light.ts` chooses a session option once. The Player identifies warp and reversed-row intermediates, since quantisation in either can erase the precision of both history textures.
- `packages/webgpu/src/graph-session.ts` uses one format decision for pipeline creation and texture allocation, including reallocation after a resize. Use RGBA16Float for the two history buffers and the indicated intermediates. Preserve explicit stage formats, including RG16Float motion vectors. Keep display composite and presentation unchanged. The original feedback experiment left blur unchanged. The blur follow-up below supersedes that part for Enhanced. Scope owns disposal as before.
- Keep asset decoding, audio, DJ and Rack layer engines, the public settings UI, tone mapping and HDR outside the experiment. Do not silently promote the profile or substitute a different format in a measurement. Surface errors follow the existing graph error path.
- Use Mleko in decision records and product prose. Preserve existing package identifiers, file paths, probe APIs and archived evidence so the previous experiments remain reproducible.

## Alternatives and costs

Upgrading only history would still quantise the warp before storage. Upgrading every intermediate would conflate blur and presentation changes with feedback. A second importer would duplicate compatibility logic. Four full-size RGBA textures at eight bytes per pixel instead of four add about 31.6 MiB at 1080p and 126.6 MiB at 4K when all four are allocated. These are calculated payloads, excluding driver overhead. Floating-point colour can leave the normalised range and propagate nonfinite values through recursive expressions.

## Implementation and acceptance

1. Exercise both modes in `apps/playground/browser/enhanced.spec.ts` with 100 additions of a horizontal ramp from 0 to 0.001. Expect black from Authentic and at least 24 distinct red levels peaking near 25/255 from Enhanced. Confirm Authentic still passes the 552 original presets and retains all 2,760 browser hashes.
2. Run both browser modes with the same 20 original files, score and clocks at 1920×1080 and 3840×2160. Compare with retained native projectM 4.1.8 samples. Measure GPU completion separately from recording and check the browser scheduler on the heavy Flower case.
3. Review [the results](../../verification/mleko-enhanced/RESULTS.md) and three-way clips for visible improvements, lost detail and instability. A pixel difference alone cannot justify switching. Keep the feature experimental if visual preference is unresolved, any previously active output collapses, or the 16.67 ms p95 budget is exceeded. Any wider rollout requires a separate decision.

## Bounded warp feedback · 12 December 2026

[Unbounded Enhanced](../../verification/mleko-enhanced/RESULTS.md) retained small increments but lost trails in Pogo-cubes. A two-frame browser probe demonstrated how finite values below zero and above one survive a float write and change the next frame. The Player now requests a bounded warp when importing a programmable scene under Enhanced. Both authored and fallback warp shaders apply WGSL `saturate` to their final colour before writing RGBA16Float. Intermediate calculations retain their signed range. The composite shader and overlay blends remain unchanged. Values outside the normalised range can still originate after the warp during additive blending.

[The four-way study](../../verification/mleko-bounded/RESULTS.md) retains projectM 4.1.8, Authentic and the original Enhanced captures for comparison. Keep the query opt-in and require visual review before promotion. To reproduce the original float behaviour use commit `7d37f26`.

## Enhanced render passes · 12 December 2026

Bounded Enhanced draws the leading run of native-oriented geometry directly on the half-float warp attachment. The first history-oriented draw ends that run. This is safe because the geometry samples only previous history or local data, and the Authentic blur pyramid reads the previous frame. Repeated instances retain the same stage identity and offsets. The standalone outlines use the same native raster orientation as the interleaved ones.

The WebGPU engine retains an open colour pass across consecutive loads of the same selected feedback intermediate. A different target, a clear or a depth-tested draw starts a new pass. The earlier depth clear and discard semantics still apply. This preserves authored draw order, feedback precision and canvas size. The [4K comparison](../../verification/mleko-4k/RESULTS.md) covers the two original timing misses. Keep the existing opt-in decision.

## Player pacing · 12 December 2026

The [4K callback traces](../../verification/mleko-temporal/RESULTS.md) located a repeatable submission gap in the shared Player scheduler. A nominal 60 Hz refresh can run slightly faster than the logical clock in ADR-0001. Follow successive callbacks within 1 ms of the nominal period and re-anchor the deadline on each such refresh, consistent with DJ and Rack. Faster refresh rates retain the 60 Hz phase. Rebase on the first callback after a stall, reset or resume. Never issue catch-up draws. This decision affects automatic Player scheduling in both profiles. Manual steps, preset equations, logical ticks, audio and the DJ and Rack schedulers are unchanged.

## Bounded high-precision blur · 12 December 2026

Use RGBA16Float for the horizontal and vertical intermediates of each requested blur level in Enhanced. Apply saturation after the horizontal range transform and after the vertical edge fade. This keeps the former normalised storage range even for raw blur sampler reads. The selected format belongs to each blur stage. The WebGPU engine uses it for both pipeline creation and texture allocation. The shader still computes in float32. The weights, tap ordering, dimensions, previous-frame source, sampler offsets and decoded preset ranges remain unchanged. No extra passes are introduced.

Authentic and historical replay retain eight-bit normalised blur. A scene without blur requests allocates no blur targets. With all three levels active, the calculated extra colour payload across six textures is 2.78 MiB at 1920×1080 and 11.13 MiB at 3840×2160, excluding driver overhead.

Use the [blur study](../../verification/mleko-blur/RESULTS.md) to check gradient recovery, range boundaries, real preset motion, 4K headroom and live scheduling. Keep the existing opt-in and visual review requirements. The amplified diagnostic is evidence of precision. Viewer preference requires separate evaluation.

### Visual review · 12 December 2026

Approved the brighter trails and increased motion in chapter 03, *The Drain to Heaven*, at 1080p. The richer glow fits the intended MilkDrop character of Mleko Enhanced. Keep the bounded half-float blur without applying a global brightness boost. Check future changes for clipped highlights, lost shadow detail and excessive saturation. Authentic remains the default and the fidelity reference. This approval covers the blur comparison only.

## Geometry coverage experiment · 12 December 2026

Keep the approved Enhanced profile available unchanged. In the Player only, add `&aa=4` to `?profile=enhanced` to compare four-sample coverage. Authentic ignores the option.

Use one four-sample RGBA16Float colour attachment for the uninterrupted warp pass and its leading native-oriented geometry. Resolve once into the ordinary warp texture before the first reader. Discard the samples and reuse the attachment across frames. Release it with the other size-dependent textures. Reject a split pass, missing initial clear, extra clear, depth, custom dimensions or explicit format on the selected intermediate. This preserves draw order and adds no full-screen draws.

Coverage applies to geometry in that pass, including eligible polygon fills, outlines and thin waves. The first history-oriented draw ends coverage. Later geometry and presentation remain single-sampled. This does not address aliasing inside shader equations. Each programmable warp incurs the allocation even if there is no eligible geometry. The additional logical colour storage is 63.28 MiB at 1080p or 253.13 MiB at 4K. Actual residency depends on the driver.

The resolve feeds the next frame. Small edge changes can therefore alter an entire scene. Use the [edge and motion study](../../verification/mleko-aa/RESULTS.md) to assess both native pixels and changes in trail brightness before considering wider use.

## Presentation-only smoothing · 12 December 2026

Retire the experimental `aa=4` path. The [four-sample study](../../verification/mleko-aa/RESULTS.md) showed a repeatable loss of trail brightness in Liquid Beats. Retain its evidence and use commit `e381842` for replay.

To enable presentation-only smoothing select `?profile=enhanced&aa=display`. The Player renders the ordinary final composite into a single texture in the canvas format. One extra full-screen triangle reads it and writes to the canvas. The graph never binds that output as feedback. Reuse the texture and binding until resize or graph replacement and release them with the other render targets. Additional logical storage is 7.91 MiB at 1080p or 31.64 MiB at 4K. Authentic, unflagged Enhanced and offscreen engines bypass the pass.

Each adjacent pair of pixels exchanges up to one eighth of its encoded colour difference when it crosses a high-contrast edge with variation along that edge. Symmetric weights preserve channel sums before rounding. Straight axis-aligned steps and low contrast regions remain sharp. This operates on the completed image, including shader detail. It can soften small highlights and does not reconstruct missing subpixel geometry. Assess [history hashes, edge coverage, brightness and pacing](../../verification/mleko-display/RESULTS.md) before wider use.

### Visual review · 12 December 2026

Approved presentation-only smoothing as an opt-in Enhanced Player feature after the [display comparison](../../verification/mleko-display/RESULTS.md). Accept the slight softening of small highlights with this option enabled. Keep Authentic as the default and preserve the brighter blur in Enhanced with or without smoothing. The earlier four-sample feedback experiment remains retired.
