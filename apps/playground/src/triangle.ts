import { UiSchema } from "@effect/ui";
import { Schema } from "effect";
import { component, vertices } from "@widmo/ui-webgpu";
import type { Geometry } from "@widmo/webgpu";

const prism: Geometry = [
  [-0.76, -0.65, 0.12, 0.94, 0.85],
  [0.76, -0.65, 0.98, 0.36, 0.12],
  [0, 0.77, 0.61, 0.3, 0.99],
];

const amber: Geometry = prism.map(([x, y]) => [x, y, 1, 0.53, 0.08]);

export const Messages = UiSchema.TaggedEnum({ Toggle: {}, Recolour: {} });
export const Triangle = component({
  name: "Triangle",
  model: Schema.Struct({ visible: Schema.Boolean, amber: Schema.Boolean }),
  message: Messages,
}).make({
  init: () => ({ visible: true, amber: false }),
  update: {
    Toggle: ($) => $.evolve({ visible: (value) => !value }),
    Recolour: ($) => $.evolve({ amber: (value) => !value }),
  },
  view: (h, model) =>
    h.scene(model.visible && h.mesh.key("prism").pipe(vertices(model.amber ? amber : prism))),
});
