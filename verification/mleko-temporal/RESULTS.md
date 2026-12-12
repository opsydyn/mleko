# Mleko Player · temporal stability

| Field | Finding |
|---|---|
| result | complete |
| claim | The Player skipped an available callback in both original 4K runs. The corrected scheduler eliminated both skips when replaying the traces, and neither live retest exceeded 16.8 ms. |
| evidence | [Trace analysis](summary.py), [production replay](replay.ts), [tests](../../packages/webgpu/src/frame-pacing.test.ts), [Authentic corpus](parity.json) |
| remaining uncertainty | One Mac, Chrome hardware WebGPU and two one-minute Enhanced runs per build. No measurement of physical display repeats, audio latency or long-term A/V drift. |
| next | Review the Player change with the existing Enhanced worktree. Check a second physical refresh rate before generalising the timing result. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · baseline `e2733f2` · [previous 4K comparison](../mleko-4k/RESULTS.md).

## What happened

The Player advanced a floating deadline by exactly 1000/60 ms. Chrome's display callbacks averaged about 16.666 ms after startup. That slight difference accumulated until an available callback fell just outside the 1 ms early window. In both baseline gaps the Player received a callback 16.6 ms after the previous submission and waited for the following one. Before the change a synthetic minute with the same rounding dropped one tick (3,599/3,600). The previous rule also accepted a second draw 8 ms after a simulated stall.

[Frame pacing](../../packages/webgpu/src/frame-pacing.ts) now follows the nominal refresh, maintains a 60 Hz target on faster displays and restarts its phase after a stall. The [graph session](../../packages/webgpu/src/graph-session.ts) resets pacing on resume and reset. It keeps one decision per callback. No renderer precision, PCM, shader or manual tick changes.

## Before and after

Instrumented the graph's own callback and recorded document timeline timestamps on queue submission. All runs used the same 120 BPM repeating fixture at 3840×2160, Chrome 159.0.8154.58 on Apple M4 Pro hardware WebGPU. A gap is an interval of at least 25 ms. These intervals measure scheduling independently of the earlier GPU completion benchmark.

| Preset | Longest submission interval | Gaps | Original skipped callback |
|---|---:|---:|---:|
| Psychotic Flower | [33.4](before-8.json) → [16.8 ms](after-8.json) | 1 → 0 | 25.499 s |
| Strangely Dynamic World | [33.3](before-17.json) → [16.8 ms](after-17.json) | 1 → 0 | 23.399 s |

Each trace starts with two callback timestamps less than 0.1 ms apart. The baseline submitted both and later missed a refresh. The candidate submitted once at startup and accepted every subsequent nominal refresh. Both candidate runs recorded 3,603 intervals. Replaying the two baseline callback arrays through the new production code also produced a 16.8 ms maximum. This separates the scheduling effect from run-to-run variation. A smooth submission trace cannot guarantee a smooth physical display.

## Checks

All seven tests for the new pacing function passed, including 3,600 rounded nominal ticks, 600 draws per simulated ten seconds at 90, 120, 144, 175 and 240 Hz, and stall/reset recovery. Unit tests passed 1,346 with nine skipped. All 18 Enhanced and fidelity browser tests passed. Build, typecheck, lint, formatting, dead-code analysis and the 21 historical checksums passed. Existing bundle-size and dependency-ignore notices remain.

All 552 Authentic presets passed against retained projectM 4.1.8 references. All 2,760 checkpoint hashes and all comparison rows were unchanged. The manual corpus checks rendering independently of live scheduling.

## Reproduction

The original and candidate bundles are pinned by SHA-256 in run.py. Serve them on 127.0.0.1 ports 48769 and 48768 respectively. Use the [same inputs](../mleko-4k/RESULTS.md) with a fresh Q containing manifest.json and music.f32. Keep GPU jobs serial.

```sh
t=verification/mleko-temporal
python3 "$t/run.py" "$Q" "$PACK" before
python3 "$t/run.py" "$Q" "$PACK" after
python3 "$t/summary.py"
bun "$t/replay.ts"
```

The last two commands use the committed traces. The first two write separate captures to Q. Follow the [six-group procedure](../shared-rows-4.1.8/RESULTS.md) through verify.py to repeat Authentic verification.

**Recommendation — needs review.** Local worktree only. Enhanced remains opt-in.
