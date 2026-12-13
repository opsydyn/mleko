# Frame-2 motion coverage in girlie affairs

The two frame-2 outliers come from the rasterization of a single motion-vector segment. Correcting either those two RGBA pixels or the entire frame-2 motion attachment left the displayed RGBA hashes identical to ordinary playback at frames 1, 30, 60, 90 and 120. Both corrections were read back before the warp and verified against the intended bytes.

| Frame-2 pixel (top-down) | projectM RGBA | Mleko RGBA | Native fragment count |
| --- | --- | --- | ---: |
| (353, 120) | 0, 0, 0, 255 | 76, 25, 89, 191 | 0 |
| (351, 121) | 0, 0, 0, 255 | 31, 10, 36, 214 | 0 |

Native transform feedback captured 713 segments on the Apple M4 Pro at 640 × 400. Drawing them in order over the native background with projectM’s colors, endpoints and blend factors reproduced both outliers and their RGBA values. Letting the production vertex shader compute the endpoints from native motion-map bytes reproduced the same two outliers. ProjectM’s additive fragment-count draw found zero fragments at both locations.

Segment 513 (zero-based) runs from (353.28007, 120.43011) to (352.03041, 121.68024) in top-down pixel coordinates. Its horizontal and vertical spans differ by about 0.00047 pixels. Mleko’s major-axis test selects vertical. Rendering only this segment reproduced both errors. Forcing horizontal in both extrusion and coverage reproduced every RGBA byte in the 7 × 7 neighborhood. This establishes the coverage behavior for this segment. A general axis-selection threshold would require an independent sweep through near-diagonal endpoints.

## Impact on accumulated feedback

The first two displayed checkpoint comparisons after the intervention were frames 30 and 60. At frame 60, ordinary playback and both frame-2 substitutions produced 51,280/256,000 outliers (20.03125%). A separate paired experiment appended only a final per-frame assignment setting motion-vector alpha to zero, then ran the modified preset through **both** renderers. That pair still diverged, with 60,967 outliers (23.81523%) at frame 60. Removing motion changes the evolving image, so the difference in percentages does not quantify a motion contribution in the original. [Endpoint captures, native pixel counts, replay scores and hashes](measurements.json)

The production ledger retains **431 matches, 54 visual divergences and 67 import failures**. The next experiment should isolate shape 0 over successive frames. It adds outliers even with native incoming history, including four additional outliers at frame 30. Capture the draw’s native contribution over identical backgrounds, then measure accumulated playback with the same shape disabled in both renderers. [Earlier draw-by-draw trace](../warp-domain/prior-60-frames.jsonl.gz)

## Reproduce on macOS

Use the [pinned frame-79 motion capture setup](../noise-mq/motion-79/RESULTS.md#reproduction), native runner and an ordinary manifest including the original preset and its five reference PPMs. Use a fresh absolute scratch directory and a disposable Mleko checkout at 106cc7a. The native capture checks the original hash and ordinary checkpoint PPMs. The reference may log its previously observed GL 500 initialization/readback message.

```sh
study=verification/classic/girlie-motion
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" python3 "$study/capture.py" "$reference" "$manifest" "$scratch"
git apply "$study/browser.patch"
cp verification/classic/motion-vectors/control.spec.js apps/playground/browser/girlie-lines.spec.js
git apply "$study/lines.patch"
cp apps/playground/browser/girlie-lines.spec.js apps/playground/browser/girlie-single.spec.js
git apply "$study/single.patch"
cp "$study/impact.spec.js.in" apps/playground/browser/girlie-impact.spec.js
bun run build
export GIRLIE_MOTION="$scratch" MOTION_JOBS="$scratch/jobs.json"
MOTION_RESULT=fixed bunx playwright test -c apps/playground/playwright.config.ts girlie-lines
MOTION_SAMPLE_MAP=1 MOTION_RESULT=sampled bunx playwright test -c apps/playground/playwright.config.ts girlie-lines
MOTION_RESULT=original bunx playwright test -c apps/playground/playwright.config.ts girlie-single
FORCE_X=1 MOTION_RESULT=horizontal bunx playwright test -c apps/playground/playwright.config.ts girlie-single
bunx playwright test -c apps/playground/playwright.config.ts girlie-impact
```

Inspect the emitted images’ hashes and measured values against measurements.json. The two injected textures are checked byte-for-byte inside the impact test.
