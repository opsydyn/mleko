import fc from "fast-check";
import { Renderer } from "@effect/ui";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { component, GpuTarget, vertices } from "./index";
import { makeHost } from "./host";
import type { DrawMesh, Geometry } from "@widmo/webgpu";

const geometry: Geometry = [
  [0, 0, 1, 0, 0],
  [1, 0, 0, 1, 0],
  [0, 1, 0, 0, 1],
];
const List = component({
  name: "List",
  message: Schema.Never,
  model: Schema.Struct({}),
  props: Schema.Struct({ ids: Schema.Array(Schema.String) }),
}).make({
  init: () => ({}),
  update: {},
  view: (h) => h.scene(h.props.ids.map((id) => h.mesh.key(id).pipe(vertices(geometry)))),
});

it("keeps keyed mesh identity across moves and removes detached meshes", async () => {
  let scene: ReadonlyArray<DrawMesh> = [];
  const target = makeHost((next) => {
    scene = next;
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const root = yield* Renderer.mount(List, { ids: ["a", "b"] }, target.container).pipe(
          Effect.provide(Renderer.layer(target.host)),
          Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
        );
        yield* Effect.promise(() => expect.poll(() => scene.length).toBe(2));
        const [a, b] = scene;
        root.setProps({ ids: ["b", "a"] });
        yield* Effect.promise(() => expect.poll(() => scene[0]?.id).toBe(b?.id));
        expect(scene[1]?.id).toBe(a?.id);
        root.setProps({ ids: ["a"] });
        yield* Effect.promise(() => expect.poll(() => scene.length).toBe(1));
        expect(scene[0]?.id).toBe(a?.id);
      }),
    ),
  );
  expect(target.container.children).toHaveLength(0);
});

it("draws the surviving keys in the declared order for arbitrary subsets and permutations", async () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  await fc.assert(
    fc.asyncProperty(fc.shuffledSubarray(ids), async (order) => {
      let scene: ReadonlyArray<DrawMesh> = [];
      let commits = 0;
      const target = makeHost((next) => {
        scene = next;
        commits++;
      });
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const root = yield* Renderer.mount(List, { ids }, target.container).pipe(
              Effect.provide(Renderer.layer(target.host)),
              Effect.provideService(GpuTarget, { kind: "WidmoGpuTarget" }),
            );
            yield* Effect.promise(() => expect.poll(() => scene.length).toBe(ids.length));
            const original = new Map(ids.map((key, index) => [key, scene[index]!.id]));
            const before = commits;
            root.setProps({ ids: [...order] });
            yield* Effect.promise(() => expect.poll(() => commits).toBeGreaterThan(before));
            expect(scene).toHaveLength(order.length);
            order.forEach((key, index) => expect(scene[index]!.id).toBe(original.get(key)));
          }),
        ),
      );
      expect(target.container.children).toHaveLength(0);
    }),
    { numRuns: 48 },
  );
});
