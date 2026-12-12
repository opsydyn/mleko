/** Clip-space XY and linear RGB. Each consecutive triple forms one triangle. */
export type Vertex = readonly [x: number, y: number, red: number, green: number, blue: number];
export type Geometry = ReadonlyArray<Vertex>;

export interface DrawMesh {
  readonly id: object;
  readonly vertices: Geometry;
}

export { openSession } from "./session";

export { openGraphSession } from "./graph-session";
export type { Stage, FrameInput, SampledImageSource } from "./graph";

export { isFrameInput } from "./graph";

export {
  blends,
  openCompositor,
  openGraphMixer,
  openLayer,
  type Blend,
  type Picture,
} from "./graph-mixer";

// A picture as an old television shows it, as a Rack screen may.
export { openCathodeRay, type Tube } from "./cathode-ray";

// One device presenting to several canvases, as the Rack view's screens are.
export { attachCanvas, openDevice, type GpuDevice } from "./surface";
