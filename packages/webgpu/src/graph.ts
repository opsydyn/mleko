export interface Attachment {
  readonly target: "history" | "screen";
  readonly read: "none" | "previous" | "current";
}
export interface Stage extends Attachment {
  readonly code: string;
  readonly topology?: GPUPrimitiveTopology;
  readonly blend?: "add" | "over";
  readonly vertices: number | ((width: number) => number);
  readonly instances?: number;
}
export function validateGraph(stages: readonly Attachment[]) {
  if (stages.length < 2) throw new Error("A graph requires history and presentation");
  for (const [i, s] of stages.entries()) {
    const final = i === stages.length - 1;
    if (
      final
        ? s.target !== "screen" || s.read !== "current"
        : s.target !== "history" || s.read === "current"
    )
      throw new Error("Invalid render attachment dependency at stage " + i);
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
