// projectM's preset shader header packs q1..q32 into eight consecutive float4 uniforms.
export const shaderVectors = new Map<string, string>();
for (const [i, bank] of [..."abcdefgh"].entries()) {
  const lanes = Array.from({ length: 4 }, (_, lane) => "m_q" + (4 * i + lane + 1));
  shaderVectors.set("_q" + bank, "vec4f(" + lanes.join(",") + ")");
}
for (const wave of ["cos", "sin"]) {
  shaderVectors.set(
    "roam_" + wave,
    ".5+.5*" + wave + "(m_time*vec4f(.329,1.293,5.070,20.051)+vec4f(1.2,3.9,2.5,5.4))",
  );
  shaderVectors.set(
    "slow_roam_" + wave,
    ".5+.5*" + wave + "(m_time*vec4f(.005,.0085,.0133,.0217)+vec4f(2.7,5.3,4.5,3.8))",
  );
}
