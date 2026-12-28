# Mleko compiler and signal routing

## Use the same entry point as the player

```js
import { readFileSync as read } from 'node:fs';
import { makeEngine } from './src/engine.mjs';

const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const text = read('Duet.mleko', 'utf8');
const candidate = engine.check(text);
if (candidate.ok) {
  const plan = engine.compile(text);
  console.log(plan.kind, plan.rows, plan.weave.threads);
}
```

The example prints `hybrid 52 92`. Each check or compile calls the same WASM export. Checking validates the host programs as well as native types, without installing a runtime. Compiling commits after all stages succeed. A failure returns `{ok:false, message, offset, line, column}`. The offset is a zero-based UTF-16 index into the submitted editor string. Lines and Unicode code-point columns are one-based.

The single engine instance owns its live plan, the native kernels and independent allocation regions. The host refreshes borrowed views after memory growth. Treat native output views as temporary. Copy values for longer storage. A Weave-only commit clears the active stage slots. Stage plucks then return an empty list and stage rendering requires another Stage-capable score.

## Language boundaries

1. [Milk core](src/milk/core.mjs) handles the typed Milk catalogue, lossless archives, property values and program text. [Entity lowering](src/entity/score.mjs) resolves template bodies, parameter expressions, geometry, section cues, solo expansion and conduct expressions. The resulting program preserves source order, names and mapping to the original document. Internal `@preset`, `@template`, `@actor`, `@timeline` and `@conduct` records carry references through lowering. User-authored source cannot inject these records.
2. [Blood](engine/score.blood) parses the lowered program once. One [Kind enum](engine/types.blood) distinguishes the concrete generic instantiations and lexical bindings. A name enters scope after its initializer. Handler-local aliases, clips and return streams leave scope on block exit. A Track can be shared. There can be one of each bank type. Units distinguish beats, time in seconds or milliseconds, and whole sample positions.
3. [The compiler export](engine/lib.blood) writes a complete versioned record. Both sets of requirements must be satisfied when a program requests both capabilities. The host links scene data and validates any Milk shaders and equation programs. The Blood VMs execute equations and shader operations on the native path. Existing WebGL and SIMD rendering paths remain available.
4. [The player](src/unified.js) applies the record to the selected view and suspends the other view. The isolated frames share a compiler and main WASM memory through their parent. A view change inside Duet reuses the plan. Audio decoding, file access, Web Audio scheduling and presentation stay in the browser.

The raw WASM entry accepts the **lowered** program. For complete files such as Phantom Midway, use `makeEngine` or `tools/check.mjs` so host-side blocks are processed and linked. Documents are bounded to 512 KiB, the native program to 16 KiB, names to 80 UTF-8 bytes and simultaneously live bindings to 48. The type set covers the current DSL. Adding new primitive types or operations requires a compiler change.

## Two pluck overloads

| Type | Legal uses |
| --- | --- |
| `Memory<Pitch, Mark<Clip>>` | Indexed by a note pitch. `on pluck(dots) as mark` binds a `Mark<Clip>`. `echo` yields an `Event<Return>` for audio returns and surface ripples. |
| `Memory<Passage>` | `discover` ranks local passages and `place` pins sample offsets. `on pluck(pearls)` and `on hold(pearls)` control playback and monitoring. |
| `StereoField` and `Fabric` | A fabric's width and fold bind to side energy, mid energy or level from an analysed Track. |
| `Surface`, `Entity` and `Composite` | A surface receives pressure, pins and ripples. Actors can be built in or instantiated from templates. Composite forms feed the swarm. |
| `Milk.Preset` | The property catalogue has a separate Milk domain. A preset can feed a stage and typed conduct connections. |

For a negative example, change `monitor(pearls, mode: stereo, loop: true)` to `monitor(dots, mode: stereo, loop: true)` in Duet. The compiler points to `dots` and reports `Expected Memory<Passage>, found Memory<Pitch, Mark<Clip>>`.

## Signal expressions

[Moire.mleko](Moire.mleko) is a complete linked score. For a smaller exercise, insert this block in [Ice](Ice.mleko) immediately after the declaration of `ring`. The result, [Thread](examples/Thread.mleko), compiles to a Stage with Taffeta analysis and nine playable pearls, without a separate Weave view.

```mleko
let stereo : StereoField = analyse(song)
let gems : Memory<Passage> = remember(song, keys: 9, length: 2s, fade: 5ms)
discover(gems, beats: 1, transients: 1, width: 1)
envelope(gems, release: 900ms)

let pull : Signal = stereo.sideEnergy * 2 + stereo.level * 0.4
bind ring.bend <- pull
bind ring.twist <- (1 - stereo.correlation) * 0.5 - gems.narrow
bind ring.ripple <- gems.pulse + gems[3].pulse * 0.2
```

A Stage can use a field on its own or a passage bank on its own. Add the complete Fabric and monitor declarations from [Duet](Duet.mleko) to offer a Weave view. Keep only one instance of each bank type and one field. An unlinked Fabric retains its original width and fold grammar.

[Blood](engine/signals.blood) resolves names, checks properties and emits one forward-only program. Each `Signal` holds a unitless scalar. It can reuse any earlier Signal. Use decimal literals from 0 to 32, parentheses, unary minus, multiplication, addition and subtraction. Multiplication binds more tightly than addition and subtraction. Beats, samples and durations belong in typed arguments such as `release`. Expressions allow up to 16 levels of recursion. All bindings together allow 192 instructions. Each intermediate result is bounded to ±10,000. A routed score needs an audio source and at least one Stage destination. Each destination has a single writer, including across `conduct` and `bind`.

| Input on an already declared value | Meaning |
| --- | --- |
| `StereoField.sideEnergy`, `.midEnergy` | Fraction of the recording's power in the Side and Mid components. Both return zero in silence. |
| `StereoField.level`, `.correlation` | Stereo RMS clipped to 0–1, and left/right correlation from −1 to 1. |
| `Memory<Passage>.pulse` | Strongest active envelope, between 0 and 1. |
| `.beat`, `.transient`, `.widen`, `.narrow` | Strongest envelope in that discovery category. |
| `.manual` | Strongest envelope from a pinned passage or the latest manually played pearl. A manual strike also feeds the selected key and the overall pulse. |
| `.key`, `gems[1].pulse` … `gems[9].pulse` | Strongest key divided by 9, or zero when idle. Each indexed pulse is independent. A manual strike wins a tie. |

[Weave](weave/src/bank.mjs) measures an 80 ms window centred on the recording playhead, shifted inside the file at the edges or shortened for a shorter file. Values describe the recording before the monitor mix and one-shot voices. Discovery supplies timestamps in seconds from decoded sample positions. A transient can fall inside its audible passage. Pinned and fallback passages trigger at the passage start. Blood evaluates a smooth cubic release from each event's absolute age, so seeking to a position gives the same automatic controls each time. The release defaults to 850 ms. `envelope` sets it from 50 ms through 5 s. A played key uses the Web Audio clock and decays while the main transport is paused. Overlapping audio voices share the most recent manual trigger.

| Destination | Bounds and behaviour |
| --- | --- |
| `Surface.bend`, `.twist` | −1 to 1. Deform the same Blood mesh in Grooves and the layered view. |
| `Surface.ripple`, `.opacity` | 0 to 1. Ripple around the active key. Bind opacity to show the mesh over Milk or Swarm. |
| `Surface.morph(entity)`, `.scatter(entity)`, `.abstract` | 0 to 1. Require choreography. Use entities already in its cast. |
| `Milk.Preset.q1` … `.q32` | −32 to 32. Require a conductor. Bind a free register, and let the Milk equations or shader read it. |

The choreographer blends the routed amount into a hold or a transition towards the same actor. A scripted morph keeps its target until complete. A scripted flock retains its membership. An additional scatter outside a scripted flock launches 96 instances of the selected actor. At zero influence the authored sequence resumes its exact pose. Reducing motion suppresses these visual routes and preserves the controls and sample playback.

The JS API `engine.modulate(seconds, field, points, manualKey, manualAge)` returns one snapshot for the playhead or `null` on unlinked scores. Pass it to `engine.mesh(columns, snapshot)` after `engine.frame(sample)`, and in `{time:seconds, modulation:snapshot}` for `engine.swarm` and `plan.milkRuntime.controls`. See [the integration tests](tests/composition.test.mjs) for full examples, including active plan preservation after a failed edit.

## WASM ABI v4 for linked scores

The compiler takes the same arguments as v3. Supply 720 doubles for a general client. An unlinked score still writes just the original 96 slots. For linked programs, slot 0 is 4, the 0x04 capability flag denotes signal routing (values 5 or 7), and the previous section offsets remain unchanged. A Stage with a passage bank uses the Weave data slots even when it has no separate Weave view. The host exposes this subset as `plan.analysis`.

| Slots | Contents |
| --- | --- |
| 96–101 | Signal format 1, instruction count, zero-based morph and scatter actor slots, release in seconds, passage-bank flag |
| 102–140 | One-based output register indices, zero for unbound. Order is bend, twist, ripple, opacity, abstract, morph, scatter, q1 through q32. |
| 141–143 | Reserved |
| 144–719 | Up to 192 triples of opcode and two operands. Opcodes 0 through 5 encode literal, input, add, subtract, multiply and negate. Instruction operands reference zero-based earlier registers. |

[The VM](engine/modulation.blood) exports `mleko_modulate(programPtr, 624, livePtr, 24, outPtr, 41)` with f64 slices. The program starts at plan slot 96. Live input holds Side power share, Mid power share, level and correlation, then nine pairs of age in seconds and kind, then manual age and key. Negative ages mean pending or absent. Kinds 0–5 mean generic, beat, transient, widening, narrowing and manual. Manual key zero disables the live trigger. The VM returns 41 on success and writes the 39 controls, strongest pulse and one-based key. A rejected program or invalid observation returns zero and leaves the output untouched. The mesh accepts the original 24 motion values or an extended 28 with bend, twist, ripple and key.

## WASM ABI v3 for unlinked scores

`mleko_compile(inputPtr, byteCount, planPtr, doubleCount, textPtr, textCapacity)` takes UTF-8 and writes 96 f64 slots on success. Provide a text buffer of at least 81 bytes, preferably 512. The return value is zero on success or the one-based UTF-8 byte position on failure. The NUL-terminated text holds the title or diagnostic. An invalid document or undersized buffer leaves the plan untouched.

| Slots | Contents |
| --- | --- |
| 0–3 | Version 3, capability bits (1 Stage, 2 Weave), Stage offset 4 and Weave offset 67 |
| 4–66 | 63-slot Stage record, beginning with version 1 |
| 67–95 | 29-slot Weave record, beginning with version 2, including placement and discovery byte spans |

Unused sections are zeroed. The host copies the Stage section to a separate live buffer and decodes the Weave section into immutable values. Old standalone 63- or 29-slot compiler clients must use the new adapter.

## Regression evidence

Run `node tests/parity.mjs` to compare a sequence of instrument switches against a fixture captured from the separate original projects. The comparison covers sampled mesh and pin outputs, note returns and live cuts, layered Midway poses, scene geometry and Milk controls, Weave passage discovery and monitor matrices. It checks deterministic outputs at the chosen inputs. The Chromium screenshots are separate visual evidence. No frame-rate or pixel parity claim follows from these checks.
