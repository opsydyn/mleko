import { fma32, sincosf } from "./float32";
// projectM's preset shader header packs q1..q32 into eight consecutive float4 uniforms.
export const shaderVectors = new Map<string, string>();
for (const [i, bank] of [..."abcdefgh"].entries()) {
  const lanes = Array.from({ length: 4 }, (_, lane) => "m_q" + (4 * i + lane + 1));
  shaderVectors.set("_q" + bank, "vec4f(" + lanes.join(",") + ")");
}
// projectM computes the roaming vectors on the CPU each frame, in float32, and passes them as
// uniforms: 0.5f + 0.5f*cosf(time*k + p), with the angle fused, and the sine of the same angle.
// Clang computes each sine and cosine pair with one __sincosf_stret call.
export const roamVectors = ["roam_cos", "roam_sin", "slow_roam_cos", "slow_roam_sin"] as const;
const roamRates = [
  [
    [0.329, 1.293, 5.07, 20.051],
    [1.2, 3.9, 2.5, 5.4],
  ],
  [
    [0.005, 0.0085, 0.0133, 0.0217],
    [2.7, 5.3, 4.5, 3.8],
  ],
] as const;

/** Writes roam_cos, roam_sin, slow_roam_cos and slow_roam_sin, four lanes each, from `offset`. */
export function fillRoamVectors(time: number, out: Float32Array, offset: number): void {
  const t = Math.fround(time);
  for (const [group, [rates, phases]] of roamRates.entries())
    for (let lane = 0; lane < 4; lane++) {
      const angle = fma32(t, Math.fround(rates[lane]!), Math.fround(phases[lane]!));
      const [sine, cosine] = sincosf(angle);
      out[offset + 8 * group + lane] = fma32(0.5, cosine, 0.5);
      out[offset + 8 * group + 4 + lane] = fma32(0.5, sine, 0.5);
    }
}
