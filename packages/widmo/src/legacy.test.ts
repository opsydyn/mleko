import { describe, it, expect } from "vitest";
import { compileEquations } from "./eel";
import { shaderBody } from "./milk-shader";
describe("programmable preset equations", () => {
  it("retains user registers and executes assignments in order", () => {
    const step = compileEquations(
      "movement=movement+0.01*(bass+bass_att); q1=movement; a=if(equal(q8,1),1-sample,sample);",
    );
    const state = Object.assign(Object.create(null), { bass: 3, bass_att: 2, sample: 0.25, q8: 1 });
    step(state);
    step(state);
    expect(state.q1).toBeCloseTo(0.1);
    expect(state.a).toBe(0.75);
  });
  it("rejects unsupported calls and host language syntax", () => {
    for (const s of ["x=window.open(1)", "x=constructor(3)", "for(;;){}"])
      expect(() => compileEquations(s)).toThrow();
  });
  it("requires a shader body and rejects arbitrary directives", () => {
    expect(() => shaderBody("hello")).toThrow();
    expect(() => shaderBody("shader_body {ret = textureLoad(secret,uv,0);}")).toThrow();
  });
});
