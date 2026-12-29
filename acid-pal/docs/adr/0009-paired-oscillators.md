# ADR 0009 — Run the two oscillators through paired signal paths

Accepted for Phase 1. Preserve the sound, live control timing and the fixed gain trims from [ADR 0008](0008-sweep-and-takes.md). Reduce the cost of keeping all comparisons ready to switch.

## Scheduling and synthesis

A V8 sampling profile of the prior Wasm build attributed 39.1% of ticks to the coupled ladder and 31.9% to the earlier filter. The audio worklet must be able to crossfade to either oscillator or filter with its previous history still intact. Suspending the unheard voices would lose that state.

Saw and square share the same tuning, envelope, gate and iteration count. Pack the two raw waveforms into independent double-precision lanes for each of the four oversampled instants in an output frame. The two filter revisions each carry a separate pair of state histories. The original, revised and sweep-linked amplifiers retain independent FIR and DC history. The nonlinear solver still uses two iterations. Delays, ordering within each signal, oversampling, filter poles, saturation and modulation are unchanged.

Rust monomorphises the same operations for a single f64 in native playback and an aligned pair in the listening player. The two revisions share the affine bias calculation and feedback solve. Use ordinary Rust arithmetic so LLVM can emit f64x2 operations for Wasm SIMD. Avoid fast-math approximations and reductions across time. Convert each lane back to f32 at its original point, before the trims and crossfades.

## Deployment

The HTML build compiles two modules from this source. Try the SIMD module first. A WebAssembly compile rejection triggers the scalar build. Both modules are in the HTML, so this adds file size and preserves local operation. Instantiate one module per worklet. The export worker uses the same compiled module as playback. The default 512/48000 second latency hint is unchanged.

## Output check

The second HTML file plays the same embedded 24-bar take on B Sweep with the saw oscillator. It starts a fresh AudioContext for each request and waits for initialisation before reading the starting counters. The test ends only after the score cursor reaches the expected final frame. A stopped pass is excluded. JSON holds all completed passes, including those with underruns. AudioContext statistics describe the browser's output path. Report the requested hint, actual base latency in frames, worklet render quantum, output latency and underrun counters separately. Keep missing measurements null. No browser measurement is treated as a physical interface period.

The native check uses the min and max callback sizes reported by the stream. Confirming a target period on an actual Mac still requires that device. See the [measurement log](../benchmarks/phase-1-paired.md).
