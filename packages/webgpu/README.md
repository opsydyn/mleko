# @mleko/webgpu

WebGPU sessions, render targets, frame scheduling and compositing for Mleko.

## Tutorial

Run `bun run dev` from the [workspace root](../../README.md) and open `/?scene=triangle` on the printed URL in a WebGPU browser. Choose **Change palette** to turn the triangle amber. Toggle the mesh off and back on, then choose **Close session**. Look for **Session closed**. The [browser test](../../apps/playground/browser/triangle.spec.ts) also checks resource disposal.

## How-to guides

- To add a pass, describe its target and inputs in a `Stage`. Write a scratch target before reading it, keep sampled textures separate from the active attachment and finish with the screen pass.
- To check ordering or frame pacing, run `bun moon run webgpu:test`. The [graph tests](src/graph.test.ts) include invalid stage orders. Use `bun moon run playground:gpu` for real device and resize coverage.

## Reference

| [Public API](src/index.ts)                      | Use                                                       |
| ----------------------------------------------- | --------------------------------------------------------- |
| `Geometry`, `Vertex`, `openSession`             | Draw triangles from clip-space coordinates and linear RGB |
| `Stage`, `FrameInput`, `openGraphSession`       | Schedule passes that consume per-frame inputs             |
| `openGraphMixer`, `openCompositor`, `openLayer` | Combine pictures                                          |
| `openCathodeRay`                                | Apply the Rack television treatment                       |

## Explanation

Feedback needs two generations of a picture. A warp reads the previous picture while writing the new one. Overlays add to the new picture before the display pass samples it. Keeping those targets separate avoids reading and writing the same attachment during a pass. See [the graph implementation](src/graph.ts) and [GPU package design](../../docs/adr/0007-gpu-packages-rework.md).
