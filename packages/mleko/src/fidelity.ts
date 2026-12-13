/** The pinned reference preserves the original renderer conventions for replay. */
export type MilkProfile = "authentic" | "projectm-4.1.3";

// Sign of built-in waveform Y in WebGPU clip space, after smoothing and thick copies.
export function classicWaveY(profile: MilkProfile) {
  return profile === "projectm-4.1.3" ? -1 : 1;
}

// projectM 4.1.8 removed the extra sample offset from warp only. Composite keeps its own grid.
export function warpTexelOffset(profile: MilkProfile) {
  return profile === "projectm-4.1.3" ? 0.5 : 0;
}

export function feedbackGain(decay: number, profile: MilkProfile) {
  if (profile === "projectm-4.1.3") return decay < 0.9999 ? Math.min(decay, 0.9375) : decay;
  return Math.min(decay, 1);
}
