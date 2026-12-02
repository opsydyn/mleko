# The MilkDrop aspect vector

projectM 4.1.3 sets both shader stages’ aspect input from the current render dimensions. Its ProjectM.cpp computes aspectX and aspectY, MilkdropShader.cpp packs those values and their reciprocals into _c0, and PresetShaderHeaderGlsl330.inc aliases aspect to _c0. For a width W and height H, the first two components are W/max(W,H) and H/max(W,H). Widmo derives the four components from the dimensions already supplied to the fragment shader. A resize therefore takes effect in the active preset.

The [authored control](../../fixtures/shader-aspect.milk) encodes warp.xyz, warp.xyw, composite.xyz and composite.xyw as four color bands. Each stage has a different gain so a mistaken pass-through changes the measurement. On an Apple M4 Pro the native reference produced these center pixels at all five checkpoints.

| Render dimensions | Warp xyz | Warp xyw | Composite xyz | Composite xyw |
| --- | --- | --- | --- | --- |
| 640 × 400 | 102, 64, 102 | 102, 64, 163 | 82, 51, 82 | 82, 51, 131 |
| 400 × 640 | 64, 102, 163 | 64, 102, 102 | 51, 82, 131 | 51, 82, 82 |

The baseline browser test failed on import with “Unsupported shader symbol aspect”. The regression loads the fixture once in hardware Chrome, steps the same session through both dimensions, and checks each of the 24 channel measurements to within one RGB level.

## Original collection

All 42 originals that previously reported an unsupported aspect symbol advanced. Thirteen imported and rendered in hardware Chrome on Apple M4 Pro. Eight passed the native limits at frames 1, 30, 60, 90 and 120 with the standard synthetic stereo input. Each of the following outcomes uses the existing thresholds.

| Original | First failing checkpoint |
| --- | --- |
| Flexi + Geiss - antagonizing beat detection codes | 30 |
| Flexi + bdrv - va ultramix #148 [infinity mix] | 30 |
| Flexi - Julia fractal | Passed all five |
| Flexi - Milkcore | 60 |
| Flexi - gold plated maelstrom of chaos [mirrorized] | Passed all five |
| Flexi - intensive shader fractal | Passed all five |
| Flexi - kaleidoscope template [commented composite shader] | 120 |
| Geiss - Spiral Artifact | Passed all five |
| Hexcollie, Aderassi, BDRV, AdamFX n Flexi - It's a start | Passed all five |
| fiShbRaiN + Flexi - witchcraft unleashed | 90 |
| flexi - fractal seafood | Passed all five |
| shifter - tumbling cubes (endless) radial blur | Passed all five |
| stahlregen + flexi - what's on a moebius beasts mind | Passed all five |

The [native](mirrorized-native-120.png) and [Widmo](mirrorized-widmo-120.png) frame-120 captures show the mirrorized variant of Flexi’s gold plated maelstrom of chaos. The 29 remaining originals now stop at a different importer diagnostic, most often tan (nine), lum (five) or rand_preset (four). All 552 preset hashes were checked. Previously importable presets generated the same stage code and retain their earlier outcomes. The [current ledger](corpus.json) has 141 matched, 135 divergent and 276 import errors. The landscape/portrait check covers the authored control. The original collection comparisons ran in landscape.

Type checking, linting, formatting, the dead-code check and 312 unit tests passed. Fallow now recognizes the previous batch’s standalone classification command as a support entry. Of 46 hardware cases, 33 standard cases and eight originals passed. Five original comparisons failed on measured image differences. Zero cases were skipped. Native captures completed with the previously observed OpenGL initialization/readback and unloadable-texture warnings.

## Reproduction

Use the [pinned projectM source, original collection and build instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). For native fixture captures, supply existing output directories and pass the portrait flag as the final argument.

```sh
WIDMO_TRACE="$landscape/signals.f32" "$native" verification/fixtures/shader-aspect.milk "$landscape"
WIDMO_TRACE="$portrait/signals.f32" "$native" verification/fixtures/shader-aspect.milk "$portrait" --portrait
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'exposes all four native aspect lanes'
python3 verification/native/batch.py "$presets" "$native" "$output" \
  --baseline verification/classic/shader-declarations/corpus.json \
  --select '^Unsupported shader symbol aspect$'
```
