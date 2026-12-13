# @mleko/ui-webgpu

This package connects Effect UI scene descriptions to the [WebGPU renderer](../webgpu/README.md).

## Tutorial

From the [workspace root](../../README.md), run `bun moon run ui-webgpu:test`. Open the [host test](src/host.test.ts) and follow the list of IDs into `h.mesh.key(id)`. Find the assertion that checks identity after a move. The test uses an in-memory presentation callback, so you can inspect the scene without a GPU.

## How-to guides

- To draw a mesh, follow the [triangle](../../apps/playground/src/triangle.ts). Build a `Geometry`, give the mesh a stable key and pipe it through `vertices` inside `h.scene`.
- To mount a scene, follow [showTriangle](../../apps/playground/src/main.ts). Pass the session’s presentation callback to `makeHost`, mount into its container and provide the renderer layer and `GpuTarget`.
- To check a reorder, run the host test, then use `bun moon run playground:gpu` for the browser path.

## Reference

| [Export](src/index.ts)    | Role                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `component`, `vocabulary` | Define a component with `scene`, `mesh` and `pass` elements |
| `vertices`, `stage`       | Attach geometry to a mesh or a rendering stage to a pass    |
| `GpuTarget`               | Identify the renderer service                               |
| `makeHost`                | Create the host and container that receive UI commits       |

## Explanation

[How Mleko renders with Effect UI and WebGPU](../../docs/explanation/effect-ui-renderer.md) walks through the triangle and the Player, from mounting a component to releasing its GPU resources.

The [host](src/host.ts) preserves the identity of keyed nodes when their order changes. This lets the renderer reuse resources while presenting meshes in the new order. A removed mesh leaves the scene. The GPU session owns the lifetime of the underlying resources.
