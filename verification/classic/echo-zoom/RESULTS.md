# Animated video-echo zoom

All ten originals cleared the echo_zoom diagnostic. Five now render. Four meet the projectM 4.1.3 image tolerances at frames 1, 30, 60, 90 and 120 on the M4 Pro at 640 × 400. The two fiShbRaiN originals, *ORB – Blue Emotion* and PieturP’s *ultimate-trip-mix* pass all five checkpoints. PieturP’s *getting_concrete_visions_through_a_diafragma_version* passes the last four. At frame 1 Widmo has 213 foreground pixels in the measured interior and the reference has zero. The mean RGB error is 0.235 levels. The cause of the foreground difference remains open.

The five remaining imports reach echo_orient (three), echo_orientation (one) and echo_alpha (one). The scan verified every original’s hash. All 379 previously importable originals emit byte-identical stage shaders, and none contains an uncommented echo_zoom token. Their measurements carry forward. [Ten original outcomes](cohort.json) · [Full 552-original ledger](corpus.json)

## Clamp and draw controls

The pinned projectM comparator records the EEL frame number, raw register, clamped register and static zoom setting on each of the 120 frames. The init and frame equations each begin with the static value. A later assignment in the same frame can read values outside the clamp range. After equation evaluation the register is bounded by 0.001 and 1000. [Native trace](native-trace.txt) · [Authored fixture](../../fixtures/echo-zoom.milk)

| Captured frame | Raw assignment | After clamp | Static draw setting |
| ---: | ---: | ---: | ---: |
| 1 | −2 | 0.001 | 1.75 |
| 30 | 0.001 | 0.001 | 1.75 |
| 60 | 2.5 | 2.5 | 1.75 |
| 90 | 1000 | 1000 | 1.75 |
| 120 | 1500 | 1000 | 1.75 |

In VideoEcho::DrawVideoEcho, the base pass samples at unity. The second pass divides the UV displacement from the center by the static zoom, applies the preset’s orientation, then blends using the static echo alpha. The fixture uses a spatial gradient, horizontal reflection and 0.72 echo alpha. It also encodes values read from the init and frame registers in RGB. A literal control supplies the same downstream values without writing echo_zoom. Its five native images match the animated fixture byte for byte. Changing only the literal control’s static zoom from 1.75 to 0.75 moves 183,486–184,824 pixels per checkpoint across the 16-level error threshold. [Native frame 120](120.png) · [Measurements](checks.json)

The browser fixture stayed below 0.000012 mean absolute RGB levels at all five checkpoints, with zero pixels exceeding a 16-level channel difference. The production build, strict type checks, lint, formatting and dead-code analysis passed. All 408 unit tests and 69 hardware suite checks passed with zero hardware skips or retries.

## Reproduction

Build the native comparator with this revision’s instrumentation. Set WIDMO_ECHO_ZOOM_TRACE for a single fixture per invocation because each native process opens the trace for writing. The native echo trace uses zero-based frame numbers. The capture filenames use one-based checkpoints.

```sh
bash verification/native/build.sh "$nativeControlDirectory"
WIDMO_ECHO_ZOOM_TRACE="$tracePath" WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts \
  "$reference" verification/fixtures/echo-zoom.milk
bun run test
bun run gpu
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/wave-mode/corpus.json \
  --select 'Unsupported animated parameter echo_zoom$'
```

For the literal control, set q3 and q1 directly to 1.75, assign the fixture’s five-way expression directly to q2, and remove the echo_zoom assignments. For the static control, change only fVideoEchoZoom in the literal control. The original batch records all 25 measurements and exits nonzero for the divergent frame.
