# Resolution-independent rendering in Mleko

Accepted 12 December 2026 for the opt-in Enhanced Player reference grid and Balanced display. Extends [ADR-0012](0012-milkdrop-fidelity.md) and [ADR-0013](0013-enhanced-milkdrop-rendering.md).

## Current decision

Keep Authentic as the default. In Player use `?profile=enhanced&scale=reference&feedback=balanced` for the approved 25% display correction. The fine history stays at full strength. Only programmable composites on an exact 2× canvas use the extra passes. Other sizes retain the approved reference path. Ordinary Enhanced and reference feedback remain available independently. [Merge verification](../../verification/mleko-balanced/merge/RESULTS.md) · [Roadmap](../../ROADMAP.md)

The following studies document the decision history. The standalone sharpening, native geometry and full-strength display experiments are archived at `e5a6094`, `648ec59` and `26b25ae`. Use `4a7fd5f` to reproduce the original three-way study. Their old switches no longer select experimental paths on main. The native geometry and fine warp remain internal to Balanced.

## Context

In a 16:9 scene a one-pixel line covers half the fraction of the display at 4K that it covers at 1080p. A point covers a quarter. This changes the signal entering recursive shaders. Some presets also use texel offsets to drive feedback. Restoring stroke coverage alone cannot guarantee the same result after many frames.

## Initial waveform experiment (superseded)

Use 1080p as the reference for waveform coverage in programmable Enhanced Player scenes. Select the experiment explicitly with `?profile=enhanced&scale=waves`. Keep Authentic, historical replay and ordinary Enhanced unchanged. Keep the optional display filter independent. Use the physical framebuffer short side so resizing, orientation and pixel density follow the actual render surface.

## Alternatives

A lower internal resolution loses detail and changes the meaning of shader coordinates. A global gain changes unrelated fills and highlights. Rewriting authored texture offsets changes the interpretation of the preset. Test the waveform contribution in isolation first. Preserve authored draw order and native framebuffer orientation.

## Experiment outcome and revised decision

Supersede the waveform-only decision above. The [wave trial](../../verification/mleko-scale/waves.json) at `8ab0300` fixed an isolated horizontal stroke but overshot Liquid Beats at 4K and left The Drain to Heaven very dark. The latter combines a thick line with nonlinear warp, noise and blur. A geometry adjustment cannot control the spatial scale of the whole recursion.

Use `?profile=enhanced&scale=reference` for a separate opt-in Player experiment on graphs with the warp intermediate. Retire `scale=waves`. The Player selects the policy once in the existing Effect program. The WebGPU graph session owns allocation and lifetime. Mleko supplies the stage identities and the presentation shader. No preset names or gain corrections enter the runtime.

- Derive the reference size from the device-pixel canvas aspect. Use a short side of 1080, limiting the long side to 3840 and the device limit. Round each dimension to the nearest positive integer. Pass this size to frame equations, shader constants, geometry, warp, history, motion, blur and stage vertex counts. This keeps the authored relationships between a texel, a stroke and a feedback step.
- Keep the canvas at the requested physical size. Render the programmable composite at the larger of reference and output sizes. Its texture coordinates and texsize still refer to the simulation. At 4K the composite shader runs at 4K and the feedback contains 1080p detail at 16:9. This is a deliberate detail trade-off. The screen-only classic display samples history directly.
- For smaller outputs, integrate overlapping composite texels when reducing by up to 2× per axis. Use four bilinear taps for smaller previews to bound work. Equal or larger outputs retain the integer row flip. Apply optional display smoothing last.
- On a resize that preserves reference dimensions, retain simulation resources and replace the presentation targets and dependent bindings. Otherwise recreate the scene targets. The session scope retains responsibility for cleanup.
- Keep Authentic, historical replay, the fixed stereo path, unflagged Enhanced, DJ, Rack and audio unchanged. Removing the scale query restores normal Enhanced.

## Consequences and review

A small window can use substantially more GPU resources than it did previously. At 16:9 a pair of half-float history textures now occupies 31.64 MiB at every tested size, compared with 14.06 MiB at 720p and 126.56 MiB at 4K. These are payload sizes for history alone. Textures used by the final composite or display filter scale separately. The selected grid does not guarantee identical display pixels, especially with fine procedural patterns and point sampling.

Use the [comparison and reproduction notes](../../verification/mleko-scale/RESULTS.md) for the evidence. Assess motion, highlights, dark scenes, detail and pacing independently. Preserve the 552-preset Authentic gate, the pinned 4.1.8 controls and all original evidence. Wider use requires a separate review.

## Visual review · 12 December 2026

Approved the reference feedback grid as an explicit Enhanced option. Keep Authentic as the default and leave ordinary Enhanced unchanged. Accept the documented detail and small-screen trade-offs for this option. Evaluate any 4K detail changes separately against the approved simulation.

## Separate detail study · 12 December 2026

Test `&detail=on` only with `?profile=enhanced&scale=reference` on the experimental branch. In the existing final row flip, compare four neighbours two display pixels away. At 4K that span corresponds to one feedback texel. Increase local contrast proportionally to the upscale ratio, up to full strength at 2×. Bound each pair by one quarter of the available channel headroom at both endpoints. Ignore missing neighbours. Equal and opposite contributions preserve the encoded channel sums before output rounding. This is a spatial sharpening filter. A screen pass cannot infer information lost in a lower-resolution history.

Use the [detail study](../../verification/mleko-detail/RESULTS.md) to compare synthetic reconstruction, native-grid detail, brightness, highlights and timing. Keep this trial independent of the approved reference option. It changes neither the history inputs nor the optional smoothing pass that follows presentation.

## Native foreground study · 12 December 2026

The sharpening trial is archived at `e5a6094`. Its [measurements](../../verification/mleko-detail/RESULTS.md) remain available. The new experiment starts from the approved image path with sharpening removed.

Enable `?profile=enhanced&scale=reference&geometry=native` in Player. When a programmable composite has foreground draws and the physical canvas exceeds the reference grid, expand the bare warp into a display-sized half-float texture. Replay the current foreground there before compositing, including the original row reversals, blend order and per-instance ranges. The second half-float texture holds the opposite row orientation. Together these add 126.56 MiB of colour attachments at 3840×2160, excluding depth and driver overhead. Smaller and equal sizes skip these allocations and draws.

Evaluate preset equations and audio once. Keep their storage, motion vectors, previous-image reads, blur, shader texel units and the recursive draws on the approved grid. Use physical dimensions for display-local line and point rasterisation. Give only the composite a display image in place of current history. Resizing the display at a constant reference size preserves both feedback surfaces.

Current strokes can be finer and dimmer than their trails. Composite shaders may resample the expanded image, including background pixels. The [native geometry comparison](../../verification/mleko-geometry/RESULTS.md) separates rasterisation, feedback integrity, brightness and pacing. Keep this option experimental pending review.

## Fine feedback study · 12 December 2026

Select `?profile=enhanced&scale=reference&feedback=fine` in Player. This experiment includes the native foreground and takes precedence over `geometry=native`. Keep the accepted reference route available by removing both parameters. Only the programmable composite path at exactly twice the reference width and height uses the new history. Other sizes fall back to the reference. Arbitrary scales need a different reconstruction rule.

Run the preset warp a second time using the previous fine image. Share the reference mesh, frame constants, blur levels, geometry data, audio and random inputs. The finer warp and foreground produce a candidate colour for every physical pixel. Within each 2×2 block, subtract the four-pixel mean and add the differences to the corresponding simulation texel. Limit the differences with one common gain per channel per block so the correction fits the available headroom without shifting its mean. Preserve the simulation alpha. Feed this result into both the composite and the next fine warp. The approved history never samples these display textures.

On a display resize discard the fine image. The first fine warp samples the current simulation history, which survives a same-aspect resize. Motion vectors, blur and textured-shape reads remain reference-scale. The original 1080p feedback is authoritative for the block means, subject to half-float rounding. An authored nonlinear composite can still change the displayed brightness. A fixed sampling phase can exaggerate or conceal this change. Check full-resolution pixels separately.

The retained fine image brings the total extra colour storage to three 4K RGBA16Float textures, about 189.84 MiB over the reference. Keep this path experimental. Review [measurements, image crops and timing](../../verification/mleko-band/RESULTS.md) separately from the earlier foreground-only study.

## Independent display strength · 12 December 2026

The [fine feedback study](../../verification/mleko-band/RESULTS.md) found that repeating one reference texel over a 2×2 block changed gradients even with no additional detail. Attenuating the recursive signal also changes how quickly a preset's patterns decay. Test these two decisions independently.

In Player use `?profile=enhanced&scale=reference&feedback=balanced`. Keep `feedback=fine` available for direct comparison. Both modes use the same exact 2× eligibility, native foreground and full-strength retained image. On other grids both use the approved reference path. Remove the feedback parameter to return to the approved grid at all sizes.

For each display pixel, subtract the corresponding reference texel from the retained fine colour. Add one quarter of that difference to a bilinearly interpolated reference colour. Limit only the correction to the available channel headroom, preserving existing overbright values. Keep alpha from the smooth base. The quarter gain comes from the earlier Flower sweep and is fixed for this study. Apply it once before the authored composite. The composite can still change the final brightness and contrast.

Reuse the foreground texture after its last read for the extra display pass. The next warp continues reading the untouched fine image. No new colour surfaces are needed beyond the three in the fine experiment. Keep this path experimental pending [review of image quality, timings and both history checks](../../verification/mleko-balanced/RESULTS.md).
