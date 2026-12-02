# Frame-60 texture footprints

Each outlier samples four neighboring positions in the red channel of the post-overlay main texture. The shader subtracts opposing samples to form horizontal and vertical gradients, multiplies both by 8, and uses the reciprocal vector length for brightness. In the six outliers, the largest change in the two gradient components ranges from 0.625 to 1.000 on a 0–255 scale. The resulting final channel differences reach 17–31 levels. The red and green prior-blur samples used for the warp displacement all lie on the same clamped branch. [Captured coordinates, filter footprints, gradients and output reconstruction](taps.json)

The trace found 20 distinct red texels whose values differ in the main filter footprints. At each one, the warp and post-overlay captures contain the same red value in their respective engine. Each of those warp texels samples incoming feedback that already contains a red-channel difference. The two engines' observed warp input coordinates differ by at most one unit of the 24-bit UV encoding at these positions. The composite reconstruction uses each GPU's observed gradients and blur output. It reproduces the original final color to within one 8-bit channel level at all six pixels.

Each engine pair in the JSON lists projectM first and Widmo second. Coordinates start at the top left. The order of the four main samples is left, right, up, down. Each filter footprint lists its four texels in top-left, top-right, bottom-left, bottom-right order. UVs are observed normalized coordinates. The filtering footprints follow the linear sampler rule `floor(uv * dimensions - 0.5)`. Signed gradients are in normalized RGB units.

## Reproduce the diagnostic draws

Use the renderer from Widmo commit `5eaf661` for these pre-correction samples. The hardware probe checkout was `1f5f32b`, which has identical Widmo and WebGPU package sources. Use the original preset and the pinned macOS reference [build and collection](../RESULTS.md#reproduce-the-collection-run-on-macos). Retain the native frame-60 stages and the ordinary browser stages from the [matched-input replay](../tiling-the-tube/RESULTS.md). Supply the absolute paths of those two capture directories as `native_stages` and `browser_stages`. The browser directory contains `final.png`.

```sh
probe=verification/classic/tiling-six-pixels
out=$(mktemp -d)
python3 "$probe/coordinates.py" "$preset" "$out/presets"
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" bun verification/native/corpus.ts "$native" "$out"/presets/*.milk > "$out/native.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$out/native.log")
bun run build
WIDMO_MILK_CORPUS="$manifest" WIDMO_RGB_MASK=1 bunx playwright test -c apps/playground/playwright.config.ts -g 'native comparison' --output "$out/browser" --reporter=json > "$out/browser.json"
```

Each draw retains the preset's original equations and encodes the requested quantity after the first 59 frames. One pair records the final composite UV. Two pairs record the warp mesh UV and the warped feedback UV. Two draws record the signed red gradients, and the final draw records sampled blur RGB. The warp probes present raw history through a texel-centered point sampler. The asserted equality of warp and overlay red is checked against the ordinary captures. Packed UVs use 24 fractional bits, so adjacent diagnostic byte values can wrap even for a small coordinate difference. The diagnostic final images can therefore exceed ordinary visual tolerances. Check that all nine cases wrote the requested frame.

```sh
python3 - "$manifest" "$out" <<'PY'
from pathlib import Path
import json, sys
manifest, out = map(Path, sys.argv[1:])
for entry in json.loads(manifest.read_text()):
    name = entry["name"]
    dest = out / "samples" / name
    dest.mkdir(parents=True)
    (dest / "60.ppm").symlink_to(Path(entry["reference"]) / "60.ppm")
    png, = (out / "browser").glob("programmable-native-comparison-" + name + "/comparison/60.png")
    (dest / "browser.png").symlink_to(png)
PY
node "$probe/trace.mjs" "$native_stages" "$browser_stages" "$out/samples" "$out/taps.json"
```
