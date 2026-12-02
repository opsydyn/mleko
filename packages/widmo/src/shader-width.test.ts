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
