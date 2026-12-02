# Warp sampler addressing and animated wrap

Acid Angel now meets the native image thresholds on 73 of 120 frames, up from 10. At frame 30, the fraction of pixels differing by more than 16 RGB levels fell from 17.07% to 3.06%, still above the 3% limit. Frame 120 now matches exactly. Across the five standard checkpoints its mean absolute RGB error fell from 10.034 levels to 0.488. [Full sequence and source hash](sequence.json) · [Updated frame 30](acid-angel-widmo-30.png) · [Original native frame 30](../sampler-coordinates/acid-angel-native-30.png)

The first remaining failure is foreground precision at frame 4. The largest broad colour errors occur at frames 47–48: mean error reaches 3.82 levels at frame 47, and 8.35% of pixels exceed 16 levels at frame 48. Neither the error at those frames nor the sequence as a whole has been qualified as matched.

## Native control

The [multi-sampler fixture](../../fixtures/warp-unit-zero.milk) reads the same out-of-range coordinate through three main samplers, records the result in separate channels, and switches the wrap setting during playback. The sorted main descriptor on unit zero is `fc_main` even though the shader samples `fw_main` first. Its red channel follows the frame's clamp/repeat choice. The green and blue channels retain linear repeat. Before the change the importer rejected the per-frame wrap assignment. All five retained checkpoints now pass in hardware Chrome, with maximum mean error 0.092 levels and at most 0.157% of pixels above 16. [Control measurements](control.json) · [Sampler decision](../../../docs/adr/0003-programmable-milk.md#warp-texture-unit-zero)

## Original collection

All 552 original hashes were verified. Comparing importer results, serialized scenes and errors against `0f23f4a` identified 13 changed files. The other previously importable originals were also checked for equation references to the wrap register. All 11 importable members of the changed cohort received fresh native projectM 4.1.3 and hardware Chrome comparisons on Apple M4 Pro at 640 × 400 using the standard synthetic stereo signal. Both affected previous matches retained their status. Of the three newly rendered originals, *Redi Jedi – off the fadar* passed all five checkpoints. The other two changed files advanced to new import diagnostics. Some native reference runs emitted the macOS OpenGL unloadable-texture warning, which limits interpretation of the corresponding images.

| Collection outcome | Before | After |
| --- | ---: | ---: |
| Matched at five checkpoints | 101 | 102 |
| Rendered with a visual difference | 81 | 83 |
| GPU preparation failure | 0 | 0 |
| Import error | 370 | 367 |

The ledger carries forward outcomes for 539 originals outside this cohort. It does not claim a new full-collection browser run. [Affected originals](affected.json) · [Updated per-original ledger](corpus.json)

## Reproduce

Use the [pinned original collection and native build](../RESULTS.md#reproduce-the-collection-run-on-macos). The workspace browser suite includes the multi-sampler fixture. To compare all affected originals, run from the Widmo repository root with the preset directory, native executable and a fresh output directory:

```sh
python3 - "$work/presets" "$native" "$work/warp-regression" <<'PY'
import json, re, subprocess, sys
from pathlib import Path
names = json.loads(Path("verification/classic/warp-unit-zero/affected.json").read_text())
args = [sys.executable, "verification/native/batch.py", *sys.argv[1:],
        "--baseline", "verification/classic/sampler-coordinates/corpus.json"]
for name in names:
    args.extend(["--select", re.escape(name)])
sys.exit(subprocess.call(args))
PY
```

For the consecutive frames, pass the original Acid Angel file to `verification/native/corpus.ts` with `WIDMO_ALL_FRAMES=1`, `WIDMO_RGB_MASK=1` and `WIDMO_TEXTURE_DIR` set to the repository's `packages/widmo/assets`. The assertions report the remaining divergent frames and write the measured differences.

The [peak-frame stage trace](../acid-angel-peaks/RESULTS.md) compares the remaining errors at frames 47 and 48 and tests the composite with native inputs.
