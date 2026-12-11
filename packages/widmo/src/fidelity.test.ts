import { expect, it } from "vitest";
import { builtIn, firstLightInput, importMilk, parseMilk, programmableMilk } from "./index";

it("feeds the same three immediate and three attenuated levels to shader and equation code", () => {
  const source = [
    "PSVERSION_COMP=2",
    "[preset00]",
    "per_frame_1=q1=bass;q2=mid;q3=treb;q4=bass_att;q5=mid_att;q6=treb_att;",
    "comp_1=`shader_body {ret=float3(bass,mid,treb)+float3(bass_att,mid_att,treb_att);}",
  ].join("\n");
  for (const profile of [undefined, "projectm-4.1.3"] as const) {
    const result = importMilk(source, undefined, undefined, profile);
    if (result.kind !== "graph") throw new Error("Expected programmable preset");
    const { input } = result.scene;
    const data = new Float32Array(input.storageFloats);
    const uniforms = new Float32Array(4);
    for (let tick = 0; tick < 30; tick++) input.fill(tick, 640, 400, uniforms, data);
    const equations = data.slice(0, 6);
    expect(equations[2]).toBeCloseTo(2.035011, 5);
    // This shader uses no optional inputs after the six bands.
    expect(data.slice(-6)).toEqual(
      profile === "projectm-4.1.3" ? equations.map((value) => value / 100) : equations,
    );
  }
});

it("uses authored stereo decay and limits feedback gain to unity", () => {
  const uniforms = new Float32Array(28);
  const storage = new Float32Array(960);
  firstLightInput().fill(0, 640, 400, uniforms, storage);
  expect(uniforms[10]).toBe(Math.fround(builtIn.values.fdecay));
  const preset = parseMilk("[preset00]\nnWaveMode=7\nbTexWrap=0\nfGammaAdj=1\nfDecay=1.1");
  firstLightInput(undefined, "none", { preset }).fill(0, 640, 400, uniforms, storage);
  expect(uniforms[10]).toBe(1);
  firstLightInput(undefined, "none", undefined, "projectm-4.1.3").fill(
    0,
    640,
    400,
    uniforms,
    storage,
  );
  expect(uniforms[10]).toBe(0.9375);
});

it("limits the evaluated warp gain each frame while equations retain the authored value", () => {
  const source = "[preset00]\nper_frame_1=decay=if(equal(frame,0),0.97,1.1);q1=decay;";
  for (const profile of [undefined, "projectm-4.1.3"] as const) {
    const { input } = programmableMilk(source, undefined, undefined, profile);
    const uniforms = new Float32Array(4);
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, 640, 400, uniforms, storage);
    expect(uniforms[3]).toBe(profile === "projectm-4.1.3" ? 0.9375 : Math.fround(0.97));
    input.fill(1, 640, 400, uniforms, storage);
    expect(storage[0]).toBe(Math.fround(1.1));
    expect(uniforms[3]).toBe(profile === "projectm-4.1.3" ? Math.fround(1.1) : 1);
  }
});
