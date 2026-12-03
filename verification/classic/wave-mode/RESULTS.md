# Waveform mode in preset equations

Native projectM 4.1.3 loads the static preset mode into the per-frame EEL register before initialization and again before each frame’s equations. The waveform draw selects its geometry from preset state. A frame equation can read and write the register, and later equations can use the resulting value. Its fractional part survives. The per-pixel context has no built-in waveform mode.

## Switching control

The [authored fixture](../../fixtures/wave-mode.milk) selects double-line geometry with nWaveMode=7. Its init equation saves the incoming mode and overwrites the register. On each frame another equation records the starting mode, assigns either 0.25 or 6.75, then records the result. Composite RGB shows the frame’s starting value, its assigned value and the initial value, in that order. The background stays below the foreground threshold so the waveform itself determines geometric precision and recall.

The native background alternates between (36, 1, 36) and (36, 34, 36). A control with literal register values and no writes to wave_mode produced identical images at frames 1, 30, 60, 90 and 120. Changing only the static geometry selector in that control from 7 to 0 changed 3,888–3,892 pixels per checkpoint. [Native frame 30](30.png) · [Native frame 60](60.png) · [Verification record](checks.json)

## Original replays

All 14 first diagnostics for wave_mode cleared. Ten originals now render and 47 of their 50 checkpoints meet the existing tolerances on the M4 Pro at 640 × 400. *Painful Plasma (Multi-Wave Mirrored Rage (Triangle Tweak))* misses frames 30 and 60. *Picture Of Poison* misses frame 120. The other eight match all five checkpoints. Two independent replays reproduced all 50 measurements. The four remaining import failures are one per-pixel expression, two malformed per-frame assignments and one unsupported echo_orientation assignment. [Per-original outcomes](cohort.json)

Six other previously importable files contain reads of wave_mode. Replaying those files produced the same 30 measurements as the preceding ledger. All 552 hashes passed the membership check. Measurements for the 363 other prior imports carry forward. The updated ledger records 379 renderable originals, of which 245 match all five sampled frames. [Full corpus measurements](corpus.json)

The production build, strict type checking, lint, formatting and dead-code analysis passed. All 407 unit tests and 68 hardware checks passed with zero hardware skips or retries.

## Reproduction

From the repository root, build the pinned projectM comparator, capture the fixture and run the suites. To reproduce the literal control, replace the init block with q3=7 and the first two assignments in the frame block with q1=7 and a direct assignment of the alternating expression to q2. Remove the later q2=wave_mode assignment. For the geometry control, repeat that capture with nWaveMode=0. Keep the composite identical across all three captures.

The batch selects newly admitted files and changed diagnostics automatically. The additional name selector below replays the six historical readers in the qualified cohort. Existing visual divergences produce a nonzero comparison exit status.

```sh
bun run test
bun run gpu
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/wave-mode.milk
readers=$(python3 -c 'import json,re; print("^("+"|".join(re.escape(r["name"]) for r in json.load(open("verification/classic/wave-mode/cohort.json")) if r["previous"]!="import-error")+")$")')
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/noise-hq/corpus.json \
  --select 'Unsupported animated parameter wave_mode$' --select "$readers"
```
