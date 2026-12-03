# Nested shader blocks and matrix initializers

All 18 originals whose first diagnostic at baseline `8aa0e5e` was “Unsupported nested shader block or initializer” were rescanned. Two newly importable originals completed 120 logical frames each on Apple M4 Pro in projectM 4.1.3 and hardware Chrome. Both received the same synthetic stereo input. [Every original and its next diagnostic](cohort.json) · [Updated compatibility ledger](corpus.json)

| Original | Checkpoints meeting all four image criteria | First divergent checkpoint |
| --- | --- | --- |
| ORB – Planetary Alignment Acid Burn | 1, 30, 60, 90 | 120 |
| shifter – liquid circuitry | 1 | 30 |

A separate fixture uses a nonsymmetric row-major matrix, exercises multiplication on both sides and consumes a variable inside a nested conditional. Both renderers produced identical RGB images at all five checkpoints. This isolates the meaning of the supported operations. The first differing draws of the two originals remain unknown. [Fixture](../../fixtures/shader-scopes.milk) · [Measured checkpoint errors](fixture.json)

The 16 other originals stop at five volume texture reads, four uses of `tan`, two high-quality noise dimension references, two integer declarations, one loop, one missing named texture and one parenthesized comma expression. These are first diagnostics. An original can have further unsupported operations. Three files outside the selected 18 now expose missing `_qa` or `_qb` shader symbols and still fail import.

The 311 previously importable originals emitted byte-identical WGSL for every stage on the baseline and candidate. Their earlier visual measurements carry forward. The current totals across 552 originals are **169 matched, 144 visually divergent and 239 import errors**. The two new replays contribute five passing and five divergent checkpoints.

Type checking, linting, formatting, dead-code checks and the production build passed. The unit suite passed 399 tests. The hardware browser suite including the authored fixture passed 58 tests with zero skips or retries. [Verification record](checks.json)

## Reproduction

Use a native reference built from the pinned projectM source and the original preset collection in the [collection report](../RESULTS.md). The batch command retains the import scan, native references, browser readbacks and measured ledger. A nonzero comparison exit is expected for this cohort because two rendered originals diverge.

```sh
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/tiling-frame-120/corpus.json \
  --select 'Unsupported nested shader block or initializer'
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/shader-scopes.milk
bun run build
WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$fixtureManifest" bunx playwright test \
  -c apps/playground/playwright.config.ts programmable.spec.ts -g 'native comparison'
```
