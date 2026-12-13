# CPU mesh arithmetic and the complete replay

The measured CPU reduction reproduces all 825 transformed mesh coordinates on frames 19 and 33 in each axis and all except one Y coordinate on frame 23. The absolute interpolation control uses the baseline shader. A second control measures differences relative to the first corner of each triangle. Both completed a 120-frame original replay in hardware Chrome on Apple M4 Pro. The authored edge fixture additionally measures the isolated original texel at each intervention frame. [Control data](reduced-controls.json)

| Ordinary frame | Baseline interpolation, reduced CPU mesh | First-corner interpolation, reduced CPU mesh |
| --- | ---: | ---: |
| 30 | 1 | 4 |
| 39 | 5 | 9 |
| 60 | 0 | 1 |
| 69 | 0 | 3 |
| 90 | 19 | 26 |
| 120 | 92 | 51 |

Values count pixels whose largest RGB error exceeds 16. On the authored fixture, the baseline interpolation and reduced CPU mesh give red 175, 22 and 20 at frames 19, 23 and 33. ProjectM gives 176, 22 and 19. Flexi – mindblob 2.0 stays within the four collection criteria using this baseline interpolation control. Its frame-120 mean absolute RGB error is 0.8758 and 1.6473% of pixels cross 16 levels.

The native shader uses smooth varying interpolation and submits the same corner order per cell as the baseline WGSL. Every captured clip W is one. The APIs specify interpolation at pixel centers and do not prescribe first-corner arithmetic for a smooth varying. A physical inversion of framebuffer Y does have a reference basis in the renderer's projection and texture flips. Precise rounding effects remain specific to the observed implementations. [OpenGL 3.3 §3.6.1](https://registry.khronos.org/OpenGL/specs/gl/glspec33.core.pdf#page=132) · [WGSL interpolation](https://www.w3.org/TR/WGSL/#interpolation) · [WebGPU coordinate systems](https://www.w3.org/TR/webgpu/#coordinate-systems)

For reproduction use a disposable renderer checkout at 184c5a1 with the original collection references. Apply cpu-reduction.patch and replay the original and the three-pixel authored fixture. Apply first-corner.patch to the same checkout and replay the original again. Both renderer controls used the ordinary hardware qualification procedure with MLEKO_ALL_FRAMES=1 and MLEKO_RGB_MASK=1. The candidate patches are research controls.
