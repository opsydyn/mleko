type Intermediate = `target:${string}`;
interface Attachment {
  /** Scratch pass used only above the simulation resolution. Local draws get display dimensions. */
  readonly displayOnly?: boolean;
  /** This display branch requires exactly two physical pixels per simulation texel on each axis. */
  readonly doubleGrid?: boolean;
  /** Substitute this display-only input when rendering above the simulation resolution. */
  readonly displayRead?: Intermediate;
  /** Retain the contents of an intermediate target written earlier in this frame. */
  readonly loadIntermediate?: boolean;
  readonly target: "previous" | "history" | "screen" | Intermediate;
  readonly read: "none" | "previous" | "current" | Intermediate;
  readonly readFrame?: "previous";
  readonly auxiliary?: Intermediate | readonly Intermediate[];
  /** A previous-frame sample must precede this frame's writer of the retained target. */
  readonly auxiliaryFrame?: "previous";
}
export interface SampledImageSource {
  /** Trusted application asset, sampled with linear repeat. */
  readonly imageUrl?: string;
  /** Trusted tightly packed RGBA8 volume in X, Y, Z order. */
  readonly volume?: {
    readonly url: string;
    readonly width: number;
    readonly height: number;
    readonly depth: number;
  };
  /** Trusted, immutable straight RGBA8 texels shared by object identity. */
  readonly imagePixels?: Pick<ImageData, "data" | "width" | "height">;
}
export interface Stage extends Attachment, SampledImageSource {
  readonly code: string;
  /** Consecutive sample groups after the stage's first image at group 1. */
  readonly additionalImages?: readonly SampledImageSource[];
  readonly format?: "rg16float" | "rgba16float";
  readonly addressMode?: "clamp-to-edge" | "repeat";
  readonly dimensions?: (width: number, height: number) => readonly [number, number];
  readonly topology?: GPUPrimitiveTopology;
  readonly blend?: "add" | "over";
  /** Use the color factors for attachment alpha, or replace it with source alpha (default). */
  readonly alphaBlend?: "match-color" | "replace";
  readonly vertices: number | ((width: number) => number);
  readonly instances?: number;
  /**
   * Test fragments against a 16-bit depth cleared to zero: one draws only where its depth is
   * above every earlier fragment's. A stage that gives each instance one depth, rising with the
   * instance, draws each pixel once per instance, by the first of its triangles to cover it.
   */
  readonly depthTest?: "greater";
  /** Repeated uses of this stage address consecutive vertex ranges in scene order. */
  readonly vertexRange?: {
    readonly stride: number;
    readonly count: (storage: Float32Array, occurrence: number) => number;
  };
}
export function auxiliaryTargets(stage: Attachment): readonly Intermediate[] {
  return typeof stage.auxiliary === "string" ? [stage.auxiliary] : (stage.auxiliary ?? []);
}
export function validateGraph(stages: readonly Attachment[]) {
  if (stages.length < 2) throw new Error("A graph requires history and presentation");
  const display = new Set(stages.filter((s) => s.displayOnly).map((s) => s.target as string));
  const written = new Set<string>();
  const targets = new Set(stages.map((s) => s.target));
  // Targets that have taken a copy of the previous frame. The previous frame may still be drawn
  // on while its only reader so far is the intermediate that this stage returns to it.
  const previousReaders = new Set<string>();
  const validInput = (key: Attachment["read"], prior: boolean, target: string) => {
    if (key === target) return false;
    if (prior)
      return key.startsWith("target:") && !written.has(key) && targets.has(key as Intermediate);
    return key === "none" || key === "previous" || written.has(key);
  };
  for (const [i, s] of stages.entries()) {
    const target = s.target === "history" ? "current" : s.target;
    const auxiliary = auxiliaryTargets(s);
    if (
      (s.target === "screen") !== (i === stages.length - 1) ||
      (s.target === "screen" && s.read !== "current") ||
      (s.doubleGrid && !s.displayOnly) ||
      (s.displayOnly && !target.startsWith("target:")) ||
      display.has(target) !== !!s.displayOnly ||
      (!s.displayOnly && (display.has(s.read) || auxiliary.some((key) => display.has(key)))) ||
      (s.displayRead && (s.read !== "current" || !display.has(s.displayRead))) ||
      (s.displayRead && !validInput(s.displayRead, false, target)) ||
      !validInput(s.read, !!s.readFrame, target) ||
      (target === "previous" &&
        [...previousReaders].some((reader) => reader !== s.read || s.readFrame)) ||
      (s.loadIntermediate && (!target.startsWith("target:") || !written.has(target))) ||
      (s.auxiliaryFrame && !auxiliary.length) ||
      (s.auxiliary && !auxiliary.length) ||
      auxiliary.length > 3 ||
      auxiliary.some((key) => s.read === "none" || !validInput(key, !!s.auxiliaryFrame, target))
    )
      throw new Error("Invalid render attachment dependency at stage " + i);
    if (s.read === "previous") previousReaders.add(target);

    written.add(target);
  }
}
export interface FrameInput {
  readonly storageFloats: number;
  readonly uniformFloats?: number;
  readonly reset: () => void;
  readonly fill: (
    tick: number,
    width: number,
    height: number,
    uniforms: Float32Array,
    storage: Float32Array,
  ) => void;
}

export function isFrameInput(value: unknown): value is FrameInput {
  return (
    typeof value === "object" &&
    value !== null &&
    "fill" in value &&
    typeof value.fill === "function" &&
    "reset" in value &&
    typeof value.reset === "function" &&
    "storageFloats" in value &&
    typeof value.storageFloats === "number" &&
    Number.isSafeInteger(value.storageFloats) &&
    value.storageFloats > 0 &&
    (!("uniformFloats" in value) ||
      (typeof value.uniformFloats === "number" &&
        Number.isSafeInteger(value.uniformFloats) &&
        value.uniformFloats > 0))
  );
}
