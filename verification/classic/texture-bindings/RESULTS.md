# Native texture binding census

The prior corpus ledger identifies 15 originals whose first import error names a missing texture and eight whose first error reports multiple named images. We traced the active samplers on native frames 0 and 1 in the warp and composite programs. On Apple M4 Pro, all 23 originals ran for 120 frames in both the control and instrumented projectM 4.1.3 builds. The PPM files at frames 1, 30, 60, 90 and 120 matched byte for byte in all 115 pairs. These are native-to-native controls. Widmo’s last measured corpus totals are 371 matches, 85 visual differences and 96 import failures.

| Active binding observed | Originals | Details |
| --- | ---: | --- |
| Ordinary missing image | 11 | Seven distinct basenames resolved to a shared class of 1×1 placeholders. The probe recorded (0, 0, 0, 0). A later shader-output test measured sampled RGBA (0, 0, 0, 1). Qualified clamp and repeat sampler modes survived resolution. |
| Unfiltered random image | 4 | The test directory contained one scannable image, cells.jpg. Both random slots in *mindblob 2.0* used the same 256×256 texture object through distinct units. |
| Low- and high-quality 2D noise in one program | 5 | *glass corridor* also required nearest-repeat for low-quality noise and linear-repeat for high-quality noise. |
| 2D low-quality noise and 3D high-quality noise in one program | 2 | *Myriad Mosaics* and *Myriad Spirals* used both in their warp stage. |
| Composite shader fallback | 2 | *dots (layered)* reported an undeclared filtered random sampler. *The Shakes* reported an undeclared mfnoise. Both final composite programs sampled only the main texture. |

Categories overlap. In particular, *glass corridor* also sampled a missing image in its composite stage. The unfiltered random result depends on the contents of the scanned directory. projectM chooses among matching files with a random-device-seeded engine when there is more than one candidate. The probe zero-initializes its readback buffer and does not check the individual GL read for errors. Use the [shader-output fixture](../missing-images/RESULTS.md) for sampled alpha. Other drivers remain unqualified.

**Next implementation batch.** Resolve ordinary named reads against the asset catalogue, preserve sampler mode independently of texture identity, and handle missing names and their 1×1 size uniforms. Eleven originals exercised that path. Qualify it with a missing-texture alpha/size fixture, a known-image control and a five-checkpoint replay of every newly importable original. The two compiler fallbacks warrant separate fixtures because they change the whole composite program.

Type checking, lint, formatting and all 417 unit tests passed. The native harness logged GL error 0x500 on both the control and probe runs. All checkpoint readbacks completed and the pairwise image hashes agreed. The cause of the pre-readback diagnostic remains open.

## Evidence and reproduction

[Per-original bindings, shader hashes, diagnostics and checkpoint hashes](bindings.json) · [OpenGL probe](native.patch) · [Capture and equivalence check](capture.py)

Each binding line records native frame, stage, active uniform, texture unit, GL texture object, level-zero width and height, sampler minification filter, S wrap mode, descriptor label and RGBA readback. The final four bytes are meaningful only for 1×1 2D textures. An empty descriptor label can appear for a loaded file. Object names are process-local. In these records 9728 means nearest, 9729 linear, 10497 repeat and 33071 clamp-to-edge. The probe queries active uniforms after projectM binds the descriptors. Unused declarations can disappear during compilation. The recorded size fields omit depth.

On macOS, build the control with the repository’s normal reference build and a second copy with the binding probe enabled. From the repository root:

```sh
bash verification/native/build.sh "$work/control-reference-images"
WIDMO_BINDING_PROBE=1 bash verification/native/build.sh "$work/probe-reference-images"
```

Use the two printed reference executable paths to locate the corresponding library directories. Supply the pinned preset pack, the repository asset directory and a fresh output path:

```sh
python3 verification/classic/texture-bindings/capture.py \
  "$control/reference" "$control/lib/lib" "$probe/lib/lib" \
  "$pack" packages/widmo/assets "$work/binding-census"
```

The runner verifies every input preset hash, starts separate native processes for control and probe, requires binding observations on both frames, and checks all five checkpoint hashes before writing the ledger. The output directory retains raw images, native shader dumps, signal traces and process logs.
