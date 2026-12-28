# Phase 1 compiler contract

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

1. [Milk core](src/milk/core.mjs) handles the typed Milk catalogue, lossless archives, property values and program text. [Entity lowering](src/entity/score.mjs) resolves template bodies, parameter expressions, geometry, section cues, solo expansion and conduct expressions. The resulting program preserves source order, names and mapping to the original document. Internal `@preset`, `@template`, `@actor` and `@conduct` records carry references through lowering. User-authored source cannot inject these records.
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

## WASM ABI v3

`mleko_compile(inputPtr, byteCount, planPtr, doubleCount, textPtr, textCapacity)` takes UTF-8 and writes 96 f64 slots on success. Provide a text buffer of at least 81 bytes, preferably 512. The return value is zero on success or the one-based UTF-8 byte position on failure. The NUL-terminated text holds the title or diagnostic. An invalid document or undersized buffer leaves the plan untouched.

| Slots | Contents |
| --- | --- |
| 0–3 | Version 3, capability bits (1 Stage, 2 Weave), Stage offset 4 and Weave offset 67 |
| 4–66 | 63-slot Stage record, beginning with version 1 |
| 67–95 | 29-slot Weave record, beginning with version 2, including placement and discovery byte spans |

Unused sections are zeroed. The host copies the Stage section to a separate live buffer and decodes the Weave section into immutable values. Old standalone 63- or 29-slot compiler clients must use the new adapter.

## Regression evidence

Run `node tests/parity.mjs` to compare a sequence of instrument switches against a fixture captured from the separate original projects. The comparison covers sampled mesh and pin outputs, note returns and live cuts, layered Midway poses, scene geometry and Milk controls, Weave passage discovery and monitor matrices. It checks deterministic outputs at the chosen inputs. The Chromium screenshots are separate visual evidence. No frame-rate or pixel parity claim follows from these checks.
