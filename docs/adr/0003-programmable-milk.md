# Programmable MilkDrop scenes

Accepted 1 December 2026 for standalone Widmo.

## Context

AMP808 loads preset data into native projectM. Widmo previously implemented First Light’s fixed-function path. Its importer rejected nonzero pixel shader versions before reading the shader bodies. Three local Ibiza presets declare composite version 4. The fourth file, `003.milk`, declares both warp and composite version 2.

## Decision

Widmo interprets the preset. Numbered source entries are ordered numerically, and a bounded arithmetic interpreter runs frame, shape instance, mesh vertex and waveform point assignments in their respective contexts. The audio analyzer supplies six instantaneous and attenuated band values plus stereo PCM waveforms. A shader translator accepts declarations, assignments, selected intrinsics and texture reads. WebGPU validates every generated pipeline before Effect UI replaces the active scene.

The Effect UI view declares ordered passes and supplies a frame-input binding to the host. A frame warps the previous history texture, takes horizontal and vertical blur samples of that result, draws the geometry into history, and presents the authored composite. The renderer validates attachment dependencies and owns intermediate textures, bind groups, pipelines and frame buffers. Resize and scope closure release the relevant resources. Ordinary frames reuse the same binding and pipeline objects.

ProjectM’s native first blur allocation affects the initial history draw. Isolated main-texture, blur and register captures exposed this in `003.milk`. Matching this startup and the vertical texel offset in the horizontal blur pass brought its early feedback frames within the same tolerances as the rest of the sequence.

## Consequences

Users can switch between First Light and programmable presets through the existing picker or drop target. File errors leave the previous selection active. Shader support grows by adding language features and independently captured reference cases. The renderer’s public graph contract contains generic texture dependencies. MilkDrop parsing, coordinate conventions, blur weights and waveform semantics live in the visual package. The only native projectM executable is the offline comparator. [Corpus verification](../../verification/programmable/RESULTS.md)
