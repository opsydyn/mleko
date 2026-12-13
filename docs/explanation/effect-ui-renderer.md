# How Mleko renders with Effect UI and WebGPU

When you drop a new MilkDrop preset into the Player, the picture changes and the track keeps playing. On the next beat the picture changes again. What work does Effect UI do each time?

**Effect UI describes the scene. A WebGPU session draws successive frames of it.** Loading a preset can change the rendering passes and their inputs. A beat can change the values those passes read while the scene stays exactly the same.

## One framework, two hosts

A host tells Effect UI how to create, update, move and remove elements. Mleko uses the browser host for the shell and controls, and a [custom host](../../packages/ui-webgpu/src/host.ts) for the picture. Each has its own component tree. The shell creates the canvas and the GPU session draws into it.

```mermaid
flowchart TD
    HTML["Effect UI · HTML components"] --> Browser["BrowserHost"]
    Browser --> DOM["Buttons, status and canvas"]
    HTML -->|Control events| App["Playground"]
    App -->|Messages or props| Scene["Effect UI · GPU component"]
    Scene --> Host["Custom GPU host"]
    Host -->|Committed meshes or passes| Session["WebGPU session"]
    Audio["Audio analysis"] -->|Frame data| Session
    Session -->|Draw into canvas| DOM
```

Why use Effect UI for both? The same component model lets the controls emit typed messages and the scene respond with a new view. The browser handles buttons, keyboard focus and labels. The GPU component can describe a waveform without knowing where the controls sit. Effect scopes give both hosts a way to release resources when their work ends.

## Follow one click to the GPU

Run `bun run dev` from the repository root and open `/?scene=triangle` at the printed address in a WebGPU browser. Choose **Change palette**. The triangle turns amber.

The [HTML controls](../../apps/playground/src/controls.ts) emit `Recolour`. In [`showTriangle`](../../apps/playground/src/main.ts), the controls' `onEmit` handler forwards it to the mounted GPU component with `root.send(action)`. The [triangle component](../../apps/playground/src/triangle.ts) flips its `amber` flag and evaluates this view again.

```ts
view: (h, model) =>
  h.scene(model.visible && h.mesh.key("prism").pipe(vertices(model.amber ? amber : prism))),
```

- `h.scene` groups the drawing instructions. When `visible` is false, the scene contains no mesh.
- `key("prism")` lets Effect UI match the mesh to its previous host node across the colour change.
- `vertices(...)` supplies three vertices. Each has an XY position and a linear RGB colour. Both palettes use the same positions.

Here is how `showTriangle` connects that view to the canvas inside its Effect scope.

```ts
const session = yield* openSession(canvas);
const { host, container } = makeHost(session.present);
const root = yield* Renderer.mount(Triangle, {}, container).pipe(
  Effect.provide(Renderer.layer(host)),
  Effect.provideService(GpuTarget, { kind: "MlekoGpuTarget" }),
);
```

`openSession` acquires the drawing resources. `makeHost` creates an in-memory container for the scene and accepts the callback that will receive its meshes. `Renderer.layer(host)` supplies the host implementation. `GpuTarget` identifies the target required by the [GPU vocabulary](../../packages/ui-webgpu/src/vocabulary.ts).

## What a commit does

Effect UI reconciles the view with the existing tree. The host applies operations such as `setProp`, `insertBefore` and `remove`. At `commit()` it walks the resulting tree in order and hands the session the complete drawing instructions.

| Element | What the host collects |
| --- | --- |
| `scene` | Ordered children and an optional `FrameInput` shared by the passes |
| `mesh` | Triangle geometry and the host node itself as the mesh ID |
| `pass` | A `Stage` describing a rendering operation, its inputs and its destination |

The [mesh session](../../packages/webgpu/src/session.ts) looks up the vertex buffer by node identity. Recolouring changes the data but keeps the same byte count, so the session writes into the existing buffer. Reordering a mesh with unchanged geometry can skip the upload entirely.

Try **Toggle mesh** twice. Removing the mesh destroys its buffer. Showing it again allocates a new one. A key preserves identity through a move, and removal ends that lifetime.

## From a preset to a moving picture

The [Player](../../apps/playground/src/first-light.ts) mounts [`VisualScene`](../../packages/mleko/src/index.ts) with a graph session. Its host passes the ordered stages and frame input to `session.reconcile`. The built-in First Light scene uses four passes.

1. **Warp** samples the previous picture and transforms it into the next one.
2. **Stereo** draws the left and right waveforms over that picture.
3. **Border** adds the frame around it.
4. **Display** sends the result to the screen.

The session keeps the previous and current pictures in separate textures so the warp can read one while writing the other. This is how a line from an earlier beat can linger and bend behind the current waveform.

```mermaid
sequenceDiagram
    participant P as Player
    participant U as Effect UI and GPU host
    participant G as Graph session
    participant F as FrameInput
    participant W as WebGPU
    P->>U: root.setProps(next) on preset change
    U->>G: Commit ordered stages and input
    loop Each due frame during playback
        G->>F: fill(tick, width, height, uniforms, storage)
        F-->>G: Arrays filled from the latest signal
        G->>W: Upload data and submit passes in order
    end
```

For a programmable preset, the Player prepares the supplied stages before calling `root.setProps(next)`. The new scene can have a different number of passes. After the commit, the Player resets the feedback history and draws the new picture.

During normal track playback, [`firstLightInput`](../../packages/mleko/src/index.ts) reads stereo samples from the deck output and analyses them. The [graph session](../../packages/webgpu/src/graph-session.ts) supplies reusable typed arrays for the results. On each animation callback, [frame pacing](../../packages/webgpu/src/frame-pacing.ts) decides whether a frame is due. A due frame fills the arrays, uploads them and submits the drawing commands without sending a component message for every audio sample.

## Pause, close and device loss

Pausing cancels the animation request and keeps the graph and feedback history available. A manual step draws one frame. Resuming restarts the clock.

In the triangle demo, choose **Close session**. The controls signal completion and the inner Effect scope closes. The session releases its buffers and the [surface](../../packages/webgpu/src/surface.ts) unconfigures the canvas. The outer shell stays mounted so you can read **Session closed**. If the GPU device is lost, the session reports a failure and the shell displays the diagnostic. Leaving the page interrupts the outer scope.

The [host test](../../packages/ui-webgpu/src/host.test.ts) checks keyed moves without a GPU. The [triangle browser tests](../../apps/playground/browser/triangle.spec.ts) exercise the rendered pixels, closure and device loss. The [GPU design decision](../adr/0007-gpu-packages-rework.md) explains the package boundaries.
