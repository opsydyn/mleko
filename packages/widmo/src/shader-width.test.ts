import { expect, it } from "vitest";
import { translateShader } from "./milk-shader";

it("matches clamp operand widths for scalar bounds, scalar values and vector limits", () => {
  const compile = (expression: string) =>
    translateShader("shader_body { ret = " + expression + "; }").body;
  expect(compile("clamp(GetBlur1(uv),-.1,.1)")).toContain(
    "clamp ( sampleBlur1 ( m_uv ) , vec3f(- .1) , vec3f(.1) )",
  );
  expect(compile("clamp(0.5,float2(0,1),ret)")).toContain(
    "clamp ( vec3f(0.5) , vec3f(vec2f ( 0 , 1 ),0.) , m_ret )",
  );
  expect(compile("clamp(0.5,0,1)")).toContain("clamp ( 0.5 , 0 , 1 )");
  expect(() => compile("clamp(ret,0)")).toThrow("clamp expects three shader arguments");
});

it("preserves tangent operand width in both shader stages", () => {
  for (const stage of ["warp", "comp"] as const) {
    const { body } = translateShader("shader_body { ret = float3(tan(q1),tan(uv)); }", stage);
    expect(body).toMatch(/vec3f\s*\(\s*tan\s*\(/);
    expect(body).toMatch(/tan\s*\(\s*m_uv\s*\)/);
  }
});

it("rejects invalid tangent argument counts before GPU preparation", () => {
  for (const args of ["", "uv,q1"])
    expect(() => translateShader("shader_body { ret = tan(" + args + "); }")).toThrow(
      "tan expects one scalar or vector argument",
    );
});

it("retains four lanes for packed Q banks, preset randomness and roaming shader inputs", () => {
  for (const name of ["_qa", "_qh", "rand_preset", "roam_cos", "slow_roam_sin"]) {
    const { body } = translateShader("shader_body { ret=" + name + "; }");
    expect(body).toContain(".xyz");
  }
});

it("lowers the scalar normalization and comparison masks used by the crystal palace shaders", () => {
  const body = translateShader(
    "shader_body {float n=uv.x-.5; ret=float3(normalize(n),normalize(0.),clamp(uv.y,.8,.2)); ret *= (ret >= 0);}",
  ).body;
  expect(body).toContain("select(-1.0,1.0,m_n >= 0.0)");
  expect(body).toContain("min(max(m_uv . y,.8),.2)");
  expect(body).toContain("select(vec3f(0.0),vec3f(1.0),m_ret >= vec3f(0))");
});

it("keeps the first grouped scalar in projectM vector multiplication", () => {
  const compile = (rhs: string) =>
    translateShader("shader_body { ret=texsize.zx*" + rhs + "; }").body;
  expect(compile("(.125,.875)")).toEqual(compile("(.125)"));
  expect(() => compile("(.125,)")).toThrow("Expected shader operand");
  expect(() => compile("(.125,.875")).toThrow();
  expect(() => compile("(.125,uv)")).toThrow("Expected grouped shader scalar");
  expect(() => translateShader("shader_body { float v=(.125,.875); ret=v; }")).toThrow(
    "Expected closing shader parenthesis",
  );
});

it("binds shader remainder before addition and preserves floating operands", () => {
  const { body } = translateShader(
    "shader_body {int n=1;float t=-.25;ret=float3(1+n%2,n%2-.5,t%1);}",
  );
  expect(body).toContain("(m_n) % (i32(2))");
  expect(body).toContain("shaderMod1(m_t,");
});

it("evaluates additions before shader remainder in 4.1.3 replay", () => {
  const { body } = translateShader(
    "shader_body {int n=1;ret=float3(1+n%2,n%2-.5,1+(n%2));}",
    "comp",
    "projectm-4.1.3",
  );
  expect(body).toContain("(i32(1) + m_n) % (i32(2))");
  expect(body).toContain("(m_n) % (i32(f32(i32(2)) - .5))");
});
