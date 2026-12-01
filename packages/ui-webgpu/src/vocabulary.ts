import { Component, View } from "@effect/ui";
import { Context } from "effect";
import type { Geometry, Stage } from "@widmo/webgpu";

// The service marker makes the vocabulary a distinct renderer target.
export interface GpuTarget {
  readonly kind: "WidmoGpuTarget";
}
export const GpuTarget = Context.Service<GpuTarget>("widmo/GpuTarget");

interface Tags<M> {
  readonly scene: View.Shorthand<View.ContainerBuilder<M>>;
  readonly pass: View.ElementBuilder<M>;
  readonly mesh: View.ElementBuilder<M>;
}

interface Elements extends View.Elements {
  readonly Host: GpuTarget;
  readonly Tags: Tags<this["Msg"]>;
}

export const vocabulary: View.Vocabulary<Elements> = {
  name: "widmo-webgpu",
  tags: {
    scene: View.shorthand(new View.ContainerBuilder<never>("scene")),
    pass: new View.ElementBuilder<never>("pass"),
    mesh: new View.ElementBuilder<never>("mesh"),
  },
  textParents: [],
};
export const component = Component.withElements(vocabulary);

export const vertices =
  (geometry: Geometry) =>
  <M>(mesh: View.ElementBuilder<M>) =>
    mesh.prop("vertices", geometry);

export const stage =
  (spec: Stage) =>
  <M>(element: View.ElementBuilder<M>) =>
    element.prop("stage", spec);
