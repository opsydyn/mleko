import { classicWave } from "./classic-wave";
import { createAnalysis } from "@widmo/audio";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { compileEquations } from "./eel";
import { importMilk } from "./import-milk";
import { translatePresetStage, translateShader } from "./milk-shader";
import { geometryStage } from "./legacy-gpu";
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
  it("preserves a token boundary between numbered frame equations", () => {
    const preset = [
      "PSVERSION_COMP=2",
      "[preset00]",
      "per_frame_1=is_beat=7;beat=3;q1=is_",
      "per_frame_2=beat*2;",
      "comp_1=`shader_body {ret=q1;}",
    ].join("\n");
    expect(() => importMilk(preset)).toThrow("Unexpected equation token beat");
    const joined = programmableMilk(
      preset.replace("is_\nper_frame_2=beat", "is_beat\nper_frame_2="),
    );
    const storage = new Float32Array(joined.input.storageFloats);
    joined.input.fill(0, 640, 400, new Float32Array(joined.input.uniformFloats ?? 16), storage);
    expect(storage[0]).toBe(14);
  });
  it("rejects unsupported calls and host language syntax", () => {
    for (const s of ["x=window.open(1)", "x=constructor(3)", "for(;;){}"])
      expect(() => compileEquations(s)).toThrow();
  });
  it("requires a shader body and rejects arbitrary directives", () => {
    expect(() => translateShader("hello")).toThrow();
    expect(() => translateShader("shader_body {ret = textureLoad(secret,uv,0);}")).toThrow();
  });
});
import { programmableMilk } from "./legacy";
import type { Stage } from "@widmo/webgpu";
// The composite renders to an intermediate target, which the final stage presents.
const compositeStage = (stages: readonly Stage[]) =>
  stages.find((stage) => stage.target === "target:composite")!;
import { borderNames, borderStart, warpVertexStart, warpVertexStride } from "./legacy-gpu";
it("renders an unshaded classic circle with animated colour and an oriented video echo", () => {
  const scene = programmableMilk(
    "[preset00]\nnWaveMode=0\nfWaveAlpha=1\nfGammaAdj=1.8\nfVideoEchoAlpha=0.4\nnVideoEchoOrientation=1\nper_frame_1=wave_r=0.75;",
  );
  const data = new Float32Array(scene.input.storageFloats);
  scene.input.fill(0, 640, 400, new Float32Array(scene.input.uniformFloats ?? 16), data);
  expect(scene.stages.map((s) => s.target)).toEqual([
    "target:warp",
    "history",
    "history",
    "screen",
  ]);
  expect(data).toContain(0.75);
});

it("samples prior feedback for a textured polygon and repeats its thick outline", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_textured=1\nshapecode_0_thickoutline=1\nshapecode_0_tex_zoom=2",
  );
  expect(scene.stages[1]).toMatchObject({ target: "history", read: "target:warp" });
  expect(scene.stages[2]).toMatchObject({
    target: "history",
    read: "previous",
    addressMode: "repeat",
  });
  expect(scene.stages[2]?.code).toContain("@binding(11) var shapeSampler:sampler");
  expect(scene.stages[2]?.code).toContain("textureSampleLevel(mainImage,shapeSampler,v.uv,0.)");
  expect(scene.stages[3]?.instances).toBe(4);
});

it("evaluates boolean functions at MilkDrop's tolerance and integer remainder", () => {
  const state = Object.create(null);
  compileEquations("x=band(-1,bor(bnot(0),bnot(0.000001)));y=3*2%5;z=bnot(0.000001);")(state);
  expect(state.x).toBe(1);
  expect(state.y).toBe(6);
  expect(state.z).toBe(0);
});

it("converts remainder operands to 32-bit integers as projectM does on arm64", () => {
  const state = Object.create(null);
  compileEquations(
    "a=3000000000%10000000;b=(0-3000000000)%10000000;c=2500000000%3000000000;" +
      "d=asin(2)%7;e=(0-10)%5;f=7.9%(0-3);g=(0-7.9)%3;",
  )(state);
  // Out-of-range operands clamp to the nearest 32-bit integer, and NaN becomes zero.
  expect(state.a).toBe(2147483647 % 10000000);
  expect(state.b).toBe(-2147483648 % 10000000);
  expect(state.c).toBe(0);
  expect(state.d).toBe(0);
  // C's integer remainder takes the dividend's sign and never yields negative zero.
  expect(Object.is(state.e, 0)).toBe(true);
  expect(state.f).toBe(1);
  expect(state.g).toBe(-1);
});

it("masks first-frame overlays when shader text names a blur, comments included, as projectM does", () => {
  const masks = (warpLine: string, compLine = "") => {
    const scene = programmableMilk(
      "[preset00]\nfWaveAlpha=0\nwarp_1=`shader_body {\nwarp_2=`" +
        warpLine +
        "\nwarp_3=`ret=GetPixel(uv);}\ncomp_1=`shader_body {\ncomp_2=`" +
        compLine +
        "\ncomp_3=`ret=GetPixel(uv);}",
    );
    const data = new Float32Array(scene.input.storageFloats);
    const uniforms = new Float32Array(scene.input.uniformFloats ?? 16);
    scene.input.fill(0, 640, 400, uniforms, data);
    const first = data[32];
    scene.input.fill(1 / 60, 640, 400, uniforms, data);
    return [first, data[32]];
  };
  expect(masks("// nothing here")).toEqual([1, 1]);
  // projectM searches the raw text: these comments allocate blur and lose frame 1's overlays.
  expect(masks("// GetBlur1")).toEqual([0, 1]);
  expect(masks("/* GetBlur3 */")).toEqual([0, 1]);
  expect(masks("// sampler_blur2;")).toEqual([0, 1]);
  expect(masks("// texsize_BLUR1.xy")).toEqual([0, 1]);
  expect(masks("", "// GetBlur2")).toEqual([0, 1]);
  // Its GetBlur search is case-sensitive, and a sampler name must end at a delimiter.
  expect(masks("// getblur1")).toEqual([1, 1]);
  expect(masks("// sampler_blur1x;")).toEqual([1, 1]);
});

it("rounds int() down as projectM's floor does", () => {
  const state = Object.create(null);
  compileEquations("a=int(0-1.5);b=int(0-0.25);c=int(2.7);d=int(0-3);")(state);
  expect(state.a).toBe(-2);
  expect(state.b).toBe(-1);
  expect(state.c).toBe(2);
  expect(state.d).toBe(-3);
});

it("draws motion vectors onto previous history before warp, using the prior UV map", () => {
  const scene = programmableMilk(
    "[preset00]\nnWaveMode=0\nfWaveAlpha=0\nbMotionVectorsOn=1\nper_frame_1=mv_l=2;",
  );
  expect(scene.stages[0]).toMatchObject({
    target: "previous",
    read: "target:motion",
    readFrame: "previous",
  });
  expect(scene.stages.find((s) => s.target === "target:motion")).toMatchObject({
    format: "rg16float",
  });
});

it("uses MilkDrop's default waveform for a classic preset without nWaveMode", () => {
  expect(importMilk("[preset00]\nfWaveAlpha=1\nfGammaAdj=1.5").kind).toBe("graph");
});

it("broadcasts a literal initializer to the declared HLSL vector width", () => {
  expect(translateShader("shader_body {float3 texm=0;ret=texm;}").body).toContain("vec3f(0)");
});

it("binds a declared texture for its shader stage and specializes absent image samples without loading an asset", () => {
  const preset =
    "[preset00]\nwarp_1=`sampler sampler_cells;\nwarp_2=`shader_body { ret=tex2D(sampler_cells,uv); }";
  const { stages } = programmableMilk(preset);
  expect(stages[0]?.imageUrl).toMatch(/cells.*\.jpg/);
  expect(stages.at(-1)?.imageUrl).toBeUndefined();
  const missing = programmableMilk(preset.replaceAll("sampler_cells", "sampler_fc_missing"));
  expect(missing.stages[0]?.imageUrl).toBeUndefined();
  for (const name of ["rand00_cloud", "noise_lq_lite", "fc_cells"]) {
    expect(() => programmableMilk(preset.replaceAll("sampler_cells", "sampler_" + name))).toThrow();
  }
});

it("resolves a size-only missing image and preserves a shader-local variable of the same name", () => {
  expect(translateShader("shader_body {ret=texsize_absent.xyz;}").body).toContain("vec4f ( 1. )");
  expect(
    translateShader("shader_body {float4 texsize_absent=0;ret=texsize_absent.xyz;}").body,
  ).toContain("m_texsize_absent . xyz");
});

it("requires a declaration for each named read and ignores unused sampler declarations", () => {
  expect(() => translateShader("shader_body { ret=tex2D(sampler_cells,uv); }")).toThrow(
    "Undeclared texture sampler sampler_cells",
  );
  expect(
    translateShader("sampler sampler_unknown; shader_body { ret=GetMain(uv); }").images,
  ).toEqual([]);
});

it("evaluates the two-argument EEL sigmoid at native limits and on both slopes", () => {
  const step = compileEquations("q1=1+sigmoid(x,slope);");
  const state = { x: 0, slope: 0, q1: 0 };
  for (const [x, slope, expected] of [
    [5, 0, 0.5],
    [Math.log(3), 1, 0.75],
    [Math.log(3), -1, 0.25],
    [1000, 1, 1],
    [-1000, 1, 0],
    [Infinity, 0, 0],
  ] as const) {
    state.x = x;
    state.slope = slope;
    step(state);
    expect(state.q1).toBeCloseTo(1 + expected, 14);
  }
});

it("reads GetPixel through the main texture and treats float1 as a scalar", () => {
  const shader = translateShader("shader_body { float1 gain=0.5; ret=GetPixel(uv)*gain; }");
  expect(shader.body).toBe(
    translateShader("shader_body { float gain=0.5; ret=GetMain(uv)*gain; }").body,
  );
});

it("rounds the first tangent product at its own lane count", () => {
  const lower = (source: string) => translateShader("shader_body {ret=" + source + ";}").body;
  for (const [argument, lanes] of [
    ["uv.x", 1],
    ["uv", 2],
    ["ret", 3],
    ["float4(ret,1)", 4],
  ] as const) {
    expect(lower("tan(20*" + argument + "*1.58)")).toContain("tangentProduct" + lanes + "(");
  }
  expect(lower("tan(uv.x*20*ret)")).toContain("tangentProduct1(");
  expect(lower("tan(abs(ret)*20*1.58)")).toContain("tangentProduct3(");
  expect(lower("tan(ret)+20*ret*1.58")).not.toContain("tangentProduct");
});

it.each([0, 1])("repeats plain composite reads independently of bTexWrap=%i", (wrap) => {
  const preset = "[preset00]\nfWaveAlpha=0\nbTexWrap=" + wrap;
  for (const read of ["GetMain(uv)", "GetPixel(uv)", "tex2D(sampler_main,uv).rgb"]) {
    const { stages } = programmableMilk(
      preset +
        "\nwarp_1=`shader_body {ret=" +
        read +
        ";}\ncomp_1=`shader_body {ret=" +
        read +
        "+GetBlur1(uv);}",
    );
    const warp = stages[0]!;
    expect(warp.addressMode).toBe(wrap ? "repeat" : "clamp-to-edge");
    expect(warp.code).toContain("textureSample(mainImage,linearSampler,uv)");
    const comp = compositeStage(stages);
    expect(comp.code).toContain("textureSample(mainImage,samplerFW,uv)");
    expect(comp.code).toContain("textureSampleLevel(blurImage1,blurSampler,uv,0.)");
    expect(comp.addressMode).toBe("clamp-to-edge");
  }
});

it("leaves composite stages with no plain main read on their own samplers", () => {
  const preset = "[preset00]\nfWaveAlpha=0\ncomp_1=`sampler sampler_main; shader_body {ret=";
  for (const mode of ["FC", "FW", "PC", "PW"]) {
    const comp = compositeStage(
      programmableMilk(
        preset + "tex2D(sampler_" + mode.toLowerCase() + "_main,uv).rgb; /* GetMain(uv) */}",
      ).stages,
    );
    expect(comp.code).toContain("textureSample(mainImage,sampler" + mode + ",uv)");
    expect(comp.code).toContain(
      "fn sampleMain(uv:vec2f)->vec3f{return textureSample(mainImage,linearSampler,uv).rgb;",
    );
    expect(comp.code.match(/@binding\(9\) var samplerFW/g) ?? []).toHaveLength(
      Number(mode === "FW"),
    );
  }
});

it("retains only the requested warp inputs and builds the levels they depend on", () => {
  const { stages } = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwarp_1=`shader_body {ret=GetBlur3(uv)+GetBlur1(uv);}",
  );
  expect(stages[0]?.auxiliary).toEqual(["target:blur1", "target:blur3"]);
  expect(stages[0]?.auxiliaryFrame).toBe("previous");
  const levels = stages.filter((s) => s.dimensions);
  expect(levels.map((s) => s.read)).toEqual([
    "current",
    "target:horizontal1",
    "target:blur1",
    "target:horizontal2",
    "target:blur2",
    "target:horizontal3",
  ]);
  expect(levels.map((s) => s.dimensions!(640, 400))).toEqual([
    [320, 200],
    [160, 100],
    [80, 52],
    [80, 52],
    [32, 28],
    [32, 28],
  ]);
});

it("compiles component writes and keeps qualified history samples independent", () => {
  const code = translateShader(
    "shader_body { ret.r=tex2D(sampler_fc_main,uv).r; ret.g+=tex2d(sampler_PW_main,uv).g; ret.yx=ret.xy; }",
  ).body;
  expect(code).toContain("m_ret.x = sampleFC");
  expect(code).toContain("m_ret.y += samplePW");
  expect(code).toContain("vec2f(m_ret . xy)");
  for (const lhs of ["ret.xx", "ret.w", "ret.rx", "time.x"]) {
    expect(() => translateShader("shader_body { " + lhs + "=0; }")).toThrow();
  }
});

it("keeps alpha when a qualified texture sample is passed into length", () => {
  const code = translateShader("shader_body {ret.x=length(tex2D(sampler_pc_main,uv));}").body;
  expect(code).not.toContain(".rgb");
  expect(code).toContain("samplePC");
});

it("binds built-in noise without a sampler declaration and resolves its dimensions independently", () => {
  const preset = (expr: string) =>
    programmableMilk("[preset00]\ncomp_1=`shader_body {ret=" + expr + ";}");
  const dims = compositeStage(preset("texsize_noise_lq.xyz").stages);
  expect(dims.imagePixels).toBeUndefined();
  const pixels = compositeStage(
    preset("tex2D(sampler_noise_lq,uv).rgb+tex2D(sampler_pw_noise_lq,uv).aaa").stages,
  ).imagePixels;
  expect(pixels?.width).toBe(256);
  expect(pixels?.height).toBe(256);
  expect(pixels?.data.length).toBe(256 * 256 * 4);
  // Independent native noise-lq-texels capture, reconstructed in RGBA order.
  expect(createHash("sha256").update(pixels!.data).digest("hex")).toBe(
    "95cfd8dd4087e87812f37306d0782809c53abfa76d67b477099eb6c5af67882f",
  );
  expect(compositeStage(preset("tex2D(sampler_noise_lq,uv)").stages).imagePixels).toBe(pixels);
});

it("writes separate native warp and composite frame vectors and rewinds them on reset", () => {
  const { input } = programmableMilk(
    "MILKDROP_PRESET_VERSION=201\nPSVERSION_WARP=2\nPSVERSION_COMP=2\n[preset00]\nwarp_1=`shader_body {ret=rand_frame.rgb;}\ncomp_1=`shader_body {ret=rand_frame.wzy;}",
  );
  const out = new Float32Array(input.storageFloats),
    u = new Float32Array(4);
  input.fill(0, 640, 400, u, out);
  const first = out.slice(-8);
  expect(Array.from(first, (v) => Math.round(v * 7380))).toEqual([
    2929, 3991, 3429, 5884, 5711, 437, 2861, 60,
  ]);
  input.fill(1, 640, 400, u, out);
  expect(out.slice(-8)).not.toEqual(first);
  input.reset();
  input.fill(0, 640, 400, u, out);
  expect(out.slice(-8)).toEqual(first);
});

it("accepts prefix plus on a random component while retaining binary addition", () => {
  const body = (expr: string) => translateShader("shader_body {ret.x=" + expr + ";}").body;
  expect(body("(+rand_frame.x)+(+rand_frame.y)")).toBe(body("(rand_frame.x)+(rand_frame.y)"));
});

it.each([
  [true, true, 2, "058171089e7f8cd6f59a74e0c912ed11d121b8efc0d1208e48969b0ea135ebb0"],
  [false, true, 2, "2a113f42695cb129dcfe3500556e3aab42362221c49b7667cfe184f19fc48cfe"],
  [true, false, 0, "2a113f42695cb129dcfe3500556e3aab42362221c49b7667cfe184f19fc48cfe"],
  [true, false, undefined, "058171089e7f8cd6f59a74e0c912ed11d121b8efc0d1208e48969b0ea135ebb0"],
] as const)(
  "matches 120 native stage traces (warp %s, composite %s, level %s)",
  (warp, comp, version, hash) => {
    const source = [
      "MILKDROP_PRESET_VERSION=201",
      "PSVERSION_WARP=" + Number(warp) * 2,
      ...(version === undefined ? [] : ["PSVERSION_COMP=" + version]),
      "[preset00]",
      ...(warp ? ["warp_1=`shader_body {ret=rand_frame.xyz;}"] : []),
      ...(comp ? ["comp_1=`shader_body {ret=rand_frame.xyz;}"] : []),
    ].join("\n");
    const { input } = programmableMilk(source);
    const storage = new Float32Array(input.storageFloats),
      u = new Float32Array(4),
      digest = createHash("sha256");
    for (let i = 0; i < 120; i++) {
      input.fill(i, 640, 400, u, storage);
      if (warp) digest.update(storage.subarray(-8, -4));
      if (version !== 0) digest.update(storage.subarray(-4));
    }
    expect(digest.digest("hex")).toBe(hash);
  },
);

it("truncates a compound scalar write after evaluating its vector expression", () => {
  const { body } = translateShader(
    "shader_body {float2 a=float2(1,2); ret.y+=(a+a)*2; ret.z+=length(a);}",
  );
  expect(body).toMatch(/m_ret\.y \+= roundedProduct1\(\(.+\)\.x\);/);
  expect(body).not.toMatch(/length[^;]+\)\.x;/);
});
it("broadcasts scalar endpoints of nested lerp calls and preserves vector weights", () => {
  const { body } = translateShader(
    "shader_body {ret=lerp(ret,lerp(4,float3(2,0,0),uv.x),float3(1,0,1));}",
  );
  expect(body).toContain("vec3f(4)");
});

it("matches the native EEL rand stream through ordered operands and a second MT block", () => {
  const state: Record<string, number> = {};
  const run = compileEquations(
    "a=rand(1);b=rand(-2);c=rand(2.9);d=if(0,rand(100),rand(100));e=rand(100)/rand(20);f=rand(100)%rand(20)",
  );
  run(state);
  expect(Object.values(state)).toEqual([
    0.22772551216830628, 0.34074419092869951, 1.7873035370808337, 94.959303851928397,
    5.073028465285554, 1,
  ]);
  const draw = compileEquations("x=rand(1)");
  const boundary: number[] = [];
  for (let i = 1; i <= 626; i++) {
    draw(state);
    if (i >= 623) boundary.push(state.x!);
  }
  expect(boundary).toEqual([
    0.91333326229670397, 0.28265056788983067, 0.68763855464934343, 0.83638094804165442,
  ]);
  for (const expression of ["rand()", "rand(1,2)"])
    expect(() => compileEquations("x=" + expression)).toThrow();
});

it("shares EEL random draws across preset blocks and restarts them on session reset", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nper_frame_init_1=q1=rand(1);\nper_frame_1=q2=rand(-2);",
  );
  const storage = new Float32Array(scene.input.storageFloats);
  const draw = () => {
    scene.input.fill(0, 640, 400, new Float32Array(4), storage);
    return [...storage.slice(0, 2)];
  };
  const first = draw();
  expect(first).toEqual([Math.fround(0.22772551216830628), Math.fround(0.34074419092869951)]);
  expect(draw()).not.toEqual(first);
  scene.input.reset();
  expect(draw()).toEqual(first);
});

it("lowers uninitialized shader globals and comma declarations into invocation-local variables", () => {
  const source = `// ignored /*
    float2 a, b; /* shader_body {ret=0;} // */ sampler sampler_cells;
    float factor;
    shader_body { float r, g; a=uv; b=a*2; factor=0.5;
      r=tex2D(sampler_cells,b).r; g=r*factor; ret=float3(r,g,b.y); }`;
  const inline = `sampler sampler_cells; shader_body { float2 a; float2 b; float factor;
    float r; float g; a=uv; b=a*2; factor=0.5; r=tex2D(sampler_cells,b).r;
    g=r*factor; ret=float3(r,g,b.y); }`;
  expect(translateShader(source)).toEqual(translateShader(inline));
  for (const prelude of ["float a, a;", "float a[3];", "float a=0;", "#define A 1\n", "/*"]) {
    expect(() => translateShader(prelude + "shader_body {ret=0;}")).toThrow();
  }
});

it("counts each comma declarator toward the shader statement limit", () => {
  const names = Array.from({ length: 256 }, (_, i) => "v" + i).join(",");
  expect(() => translateShader("float " + names + "; shader_body {ret=0;}")).toThrow(
    "Shader exceeds 256 statements",
  );
});

it("broadcasts scalar pow operands and scalar x swizzles to their HLSL lane count", () => {
  const lower = (expr: string) =>
    translateShader("shader_body {float a=0.5;ret=" + expr + ";}").body;
  expect(lower("pow(ret,a)")).toContain("vec3f(m_a)");
  expect(lower("pow(a,ret)")).toContain("vec3f(m_a)");
  expect(lower("a.xxx")).toContain("vec3f(m_a)");
  expect(lower("a.r")).not.toContain("m_a . r");
});

it("exposes aspect as a four-component viewport uniform in warp and composite shaders", () => {
  const stages = programmableMilk(
    "[preset00]\nwarp_1=`shader_body {ret=aspect;}\ncomp_1=`shader_body {ret=aspect.wzy;}",
  ).stages;
  const warp = stages.find((stage) => stage.target === "target:warp" && stage.read === "previous");
  const composite = compositeStage(stages);
  expect(warp?.code).toContain("(m_aspect).xyz");
  expect(composite?.code).toContain("m_aspect . wzy");
  for (const stage of [warp, composite]) expect(stage?.code).toContain("let m_aspect=");
});

it("lowers lum with projectM weights, vector promotion and a scalar result", () => {
  const lower = (expr: string) => translateShader("shader_body {ret=lum(" + expr + ").xxx;}").body;
  expect(lower("time")).toContain("vec3f(dot(vec3f(m_time),vec3f(0.32,0.49,0.29)))");
  expect(lower("uv")).toContain("dot(vec3f(m_uv,0.),vec3f(0.32,0.49,0.29))");
  expect(lower("ret")).toContain("dot(m_ret,vec3f(0.32,0.49,0.29))");
  expect(lower("texsize")).toContain("dot(m_texsize,vec4f(0.32,0.49,0.29,0.))");
  for (const expr of ["", "ret,1", "ret,"]) expect(() => lower(expr)).toThrow();
});

it("interpolates hue_shader on the composite grid with reproducible corner colors", () => {
  const scene = (stage: string, expr: string) =>
    programmableMilk("[preset00]\n" + stage + "_1=`shader_body {ret=" + expr + ";}");
  const hue = scene("comp", "hue_shader");
  const plain = scene("comp", "0");
  expect(() => scene("warp", "hue_shader")).toThrow("Unsupported shader symbol hue_shader");
  // Every composite draws projectM's grid, and presentation copies it with one triangle.
  expect(compositeStage(hue.stages).vertices).toBe(30 * 22 * 6);
  expect(compositeStage(plain.stages).vertices).toBe(30 * 22 * 6);
  expect(plain.stages.at(-1)).toMatchObject({ target: "screen", vertices: 3 });
  expect(hue.input.storageFloats).toBe(plain.input.storageFloats + 12);
  const storage = new Float32Array(hue.input.storageFloats);
  const colors = (tick: number) => {
    hue.input.fill(tick, 640, 400, new Float32Array(4), storage);
    return [...storage.slice(-12)];
  };
  const first = colors(0);
  for (const [index, value] of [0.8735154, 0.6839196, 0.9839382, 0.8265635].entries())
    expect(first[3 * index]).toBeCloseTo(value, 5);
  expect(colors(1)).not.toEqual(first);
  hue.input.reset?.();
  expect(colors(0)).toEqual(first);
});

it("interpolates rad and ang over each stage's mesh and shares the composite grid with hue", () => {
  const source =
    "[preset00]\nwarp_1=`shader_body {ret=float3(rad,ang,0);}\ncomp_1=`shader_body {ret=";
  const polar = programmableMilk(source + "float3(ang,rad,0);}");
  const combined = programmableMilk(source + "hue_shader*rad+ang;}");
  for (const preset of [polar, combined]) {
    const warp = preset.stages.find(
      (stage) => stage.target === "target:warp" && stage.read === "previous",
    );
    const comp = compositeStage(preset.stages);
    expect(warp?.vertices).toBe(32 * 24 * 6);
    expect(comp.vertices).toBe(30 * 22 * 6);
    for (const stage of [warp!, comp]) {
      expect(stage.code).toContain("let m_rad=v.polar.x");
      expect(stage.code).toContain("let m_ang=v.polar.y");
    }
  }
  expect(combined.input.storageFloats).toBe(polar.input.storageFloats + 12);
});

it("reloads native warp radii on resize and fills a fresh destination on a repeated frame size", () => {
  const scene = (expression: string) =>
    programmableMilk("[preset00]\nwarp_1=`shader_body {ret=" + expression + ";}");
  const offset = scene("0.").input.storageFloats;
  const { input } = scene("rad");
  expect(input.storageFloats).toBe(offset + 33 * 25);
  const radius = (tick: number, width: number, height: number) => {
    const storage = new Float32Array(input.storageFloats);
    input.fill(tick, width, height, new Float32Array(4), storage);
    return storage[offset + 7 * 33 + 3];
  };
  // Float32 hypotf at mesh column 3, row 7 on the reference host.
  expect(radius(0, 640, 401)).toBe(0.8534123301506042);
  expect(radius(1, 401, 640)).toBe(0.657856822013855);
  expect(radius(2, 401, 640)).toBe(0.657856822013855);
  input.reset?.();
  expect(radius(0, 640, 401)).toBe(0.8534123301506042);
});

it("widens the native float clock before evaluating EEL time thresholds", () => {
  const source = "[preset00]\nper_frame_1=q1=above(time,last+.2);last=if(q1,time,last);";
  let current = 0;
  // Both the built-in 60 Hz clock and a playback timestamp cross at the native frames.
  for (const read of [undefined, () => () => (current + 2) / 60]) {
    const { input } = programmableMilk(source, read);
    const uniforms = new Float32Array(4);
    const storage = new Float32Array(input.storageFloats);
    const crossings = [];
    for (current = 0; current < 60; current++) {
      input.fill(current, 640, 400, uniforms, storage);
      if (storage[0]) crossings.push(current + 1);
    }
    expect(crossings).toEqual([11, 23, 35, 48]);
  }
});

it("uses projectM's mesh row positions before running per-pixel equations", () => {
  const { input } = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwarp=0\nzoom=1\nper_pixel_1=dx=0.25*above(y,0.47395833);",
  );
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  // The threshold lies between the native and double-precision values of y on row 13.
  const translationX = (row: number) =>
    storage[warpVertexStart + (row * 33 + 16) * warpVertexStride + 10];
  expect([translationX(12), translationX(13), translationX(14)]).toEqual([0.25, 0, 0]);
});

it.each([
  {
    width: 640,
    height: 400,
    translations: [
      [1, 1, 36.666664123535156, -60],
      [5, 17, 23.333335876464844, 4],
      [19, 25, -23.333335876464844, 36],
    ],
  },
  {
    width: 401,
    height: 641,
    translations: [
      [1, 1, 58.66667175292969, -37.53510284423828],
      [5, 17, 37.333335876464844, 2.5023422241210938],
      [19, 25, -37.333335876464844, 22.52105712890625],
    ],
  },
] as const)(
  "widens float32 viewport coordinates at $width × $height",
  ({ width, height, translations }) => {
    const { input } = programmableMilk("[preset00]\nper_pixel_1=dx=(y-.5)*128;dy=(x-.5)*128;");
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, width, height, new Float32Array(4), storage);
    // Translations read from projectM's mesh after executing the same equation.
    for (const [row, column, dx, dy] of translations) {
      const offset = warpVertexStart + (row * 33 + column) * warpVertexStride;
      expect([storage[offset + 10], storage[offset + 11]]).toEqual([dx, dy]);
    }
  },
);

it("lowers row-major matrix initialization and vector multiplication", () => {
  const result = translateShader("shader_body { float2x2 r={1,2,3,4}; ret.xy=mul(uv-.5,-r); }");
  expect(result.body).toContain("transpose(mat2x2f(");
  expect(result.body).toContain("(m_uv - .5) * ((-1.0 * (m_r)))");
});
it("preserves conditional scope and rejects escaped locals", () => {
  const result = translateShader("shader_body { if(q1==1){float z=2;ret*=z;} else {ret=0;} }");
  expect(result.body).toContain("if (m_q1 == 1)");
  expect(() => translateShader("shader_body {{float z=2;}ret=z;}")).toThrow(
    "Unsupported shader symbol z",
  );
});

it("rejects orphan branches, incomplete matrices and mixed matrix arithmetic", () => {
  for (const body of [
    "else {ret=1;}",
    "float2x2 m={1,2,3}; ret=1;",
    "float2x2 m={1,2,3,4}; ret=mul(1,m);",
    "float2x2 m={1,2,3,4}; ret=m+1;",
  ])
    expect(() => translateShader("shader_body {" + body + "}")).toThrow();
});

it("retains three coordinates when sampling a built-in noise volume", () => {
  const stage = compositeStage(
    programmableMilk(
      "[preset00]\ncomp_1=`shader_body {ret=tex3D(sampler_noisevol_lq,float3(uv,time)).xyz;}",
    ).stages,
  );
  expect(stage.code).toContain("texture_3d<f32>");
  expect(stage.code).toContain("sampleVolume ( vec3f");
});

it("resolves constant vector lanes and validates discarded arithmetic", () => {
  expect(translateShader("shader_body {1-ret*(1-ret);ret=ret[2];}").body).toContain("m_ret.z");
  expect(() => translateShader("shader_body {ret=uv[2];}")).toThrow(
    "Invalid constant vector index",
  );
  expect(() => translateShader("shader_body {1-host();ret=0;}")).toThrow();
});

it("resets shape t registers for each instance and clamps animated sides to 3..100", () => {
  const scene = programmableMilk(
    [
      "[preset00]",
      "fWaveAlpha=0",
      "shapecode_0_enabled=1",
      "shapecode_0_num_inst=3",
      "shape_0_init1=t1=4;",
      "shape_0_per_frame1=t1=t1+1; sides=if(equal(instance,0),200,if(equal(instance,1),-4,t1));",
    ].join("\n"),
  );
  const buffers = new Float32Array(scene.input.storageFloats);
  const uniforms = new Float32Array(scene.input.uniformFloats ?? 16);
  const fill = scene.stages.find((stage) => stage.vertexRange)!.vertexRange!;
  for (const tick of [0, 1, 2]) {
    scene.input.fill(tick, 640, 400, uniforms, buffers);
    expect([0, 1, 2].map((i) => fill.count(buffers, i))).toEqual([300, 9, 15]);
  }
});

it("nests custom blur limits per level and propagates a collapsed range to deeper levels", () => {
  const preset =
    "[preset00]\nfWaveAlpha=0\nb1n=.125\nb1x=.875\nb2n=.25\nb2x=1\nb3n=.5\nb3x=.75\ncomp_1=`shader_body {ret=GetBlur1(uv)+GetBlur2(uv)+GetBlur3(uv);}";
  const comp = compositeStage(programmableMilk(preset).stages).code;
  for (const suffix of ["*0.75+0.125", "*0.625+0.25", "*0.25+0.5"]) expect(comp).toContain(suffix);
  const collapsed = compositeStage(
    programmableMilk(preset.replace("b2x=1", "b2x=.25")).stages,
  ).code;
  expect(collapsed).toContain("*0+" + Math.fround(0.2));
  expect(collapsed).toContain("*0+" + Math.fround(Math.fround(0.35) - Math.fround(0.05)));
});

it("resolves the medium-quality 2D noise texture and its independent dimensions", () => {
  const preset = (expr: string) =>
    compositeStage(programmableMilk("[preset00]\ncomp_1=`shader_body {ret=" + expr + ";}").stages);
  expect(preset("texsize_noise_mq.xyz").imagePixels).toBeUndefined();
  const pixels = preset("tex2D(sampler_noise_mq,uv).rgb").imagePixels;
  expect(pixels?.data.length).toBe(256 * 256 * 4);
  expect(createHash("sha256").update(pixels!.data).digest("hex")).toBe(
    "f0cd823ed98fc99682faa8a0901a9fcc036427b1da24a676b6dc94c40893d0a6",
  );
  expect(preset("tex2D(sampler_pw_noise_mq,uv).aaa").imagePixels).toBe(pixels);
});

it("resolves the high-quality 2D noise texture and its independent dimensions", () => {
  const preset = (expr: string) =>
    compositeStage(programmableMilk("[preset00]\ncomp_1=`shader_body {ret=" + expr + ";}").stages);
  expect(preset("texsize_noise_hq.xyz").imagePixels).toBeUndefined();
  const pixels = preset("tex2D(sampler_noise_hq,uv).rgb").imagePixels;
  expect(pixels?.data.length).toBe(256 * 256 * 4);
  expect(createHash("sha256").update(pixels!.data).digest("hex")).toBe(
    "b6caccd03c2d467a8a17c4cc26b84a98cb46dac6b7652b73557d493eb7c68d2d",
  );
  expect(preset("tex2D(sampler_pw_noise_hq,uv).aaa").imagePixels).toBe(pixels);
  const mixed = preset("tex2D(sampler_noise_hq,uv)+tex2D(sampler_pw_noise_lq,uv)");
  expect(mixed.imagePixels).toBe(pixels);
  expect(mixed.additionalImages?.map((slot) => slot.imagePixels)).toEqual([
    preset("tex2D(sampler_noise_lq,uv)").imagePixels,
  ]);
});

it("reloads the preset waveform mode before each frame and exposes subsequent writes to EEL", () => {
  const { input } = programmableMilk(
    "[preset00]\nnWaveMode=7\nper_frame_init_1=q3=wave_mode;wave_mode=2;\nper_frame_1=q1=wave_mode;wave_mode=frame+0.25;q2=wave_mode;\nper_pixel_1=zoom=1+wave_mode;",
  );
  const storage = new Float32Array(input.storageFloats);
  for (const tick of [0, 1, 2]) {
    input.fill(tick, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
    expect(storage[warpVertexStart]).toBe(1);
    expect([...storage.slice(0, 3)]).toEqual([7, tick + 0.25, 7]);
  }
});

it("loads final-filter flags before init and each frame and preserves dependent numeric writes", () => {
  const fixture = readFileSync(
    new URL("../../../verification/fixtures/animated-darken.milk", import.meta.url),
    "utf8",
  );
  for (const [source, flags] of [
    [fixture, [1, 0, 0]],
    [
      fixture
        .replace("bDarken=1", "bDarken=-1")
        .replace("bBrighten=0", "bBrighten=2")
        .replace("bSolarize=0", "bSolarize=1"),
      [0, 1, 1],
    ],
  ] as const) {
    const { input } = programmableMilk(source + "\nper_pixel_1=zoom=1+darken+brighten+solarize;");
    const storage = new Float32Array(input.storageFloats);
    for (const [tick, raw] of [
      [0, -2],
      [29, 0],
      [59, 0.25],
      [89, 1],
      [119, 3],
    ] as const) {
      input.fill(tick, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
      expect([...storage.slice(0, 9)]).toEqual([...flags, raw, 1 - raw, raw * 0.5, ...flags]);
      expect(storage[warpVertexStart]).toBe(1);
    }
  }
});

it("reloads the static invert flag for init and each frame and preserves numeric writes", () => {
  const fixture = readFileSync(
    new URL("../../../verification/fixtures/animated-invert.milk", import.meta.url),
    "utf8",
  );
  for (const [value, flag] of [
    ["1", 1],
    ["2", 1],
    ["-1", 0],
    ["0.75", 0],
    ["1e-1", 1],
    ["2147483648", 0],
  ] as const) {
    const { input } = programmableMilk(
      fixture.replace("bInvert=1", "bInvert=" + value) + "\nper_pixel_1=zoom=1+invert;",
    );
    const storage = new Float32Array(input.storageFloats);
    for (const [tick, raw] of [
      [0, -2],
      [29, 0],
      [59, 0.25],
      [89, 1],
      [119, 3],
    ] as const) {
      input.fill(tick, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
      expect([...storage.slice(0, 3)]).toEqual([flag, raw, flag]);
      expect(storage[warpVertexStart]).toBe(1);
    }
  }
});

it("loads static gamma for init and each frame, with raw reads before the clamp", () => {
  const preset = readFileSync(
    new URL("../../../verification/fixtures/animated-gamma.milk", import.meta.url),
    "utf8",
  );
  for (const [source, expected] of [
    [preset, 1.5],
    [preset.replace("fGammaAdj=1.5", ""), 2],
  ] as const) {
    const { input } = programmableMilk(source + "\nper_pixel_1=zoom=1+gamma;");
    const storage = new Float32Array(input.storageFloats);
    for (const [tick, raw] of [
      [0, -2],
      [29, 0],
      [59, 2.5],
      [89, 8],
      [119, 12],
    ] as const) {
      input.fill(tick, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
      expect([...storage.slice(0, 3)]).toEqual([expected, raw, expected]);
      expect(storage[warpVertexStart]).toBe(1);
    }
  }
});

it("loads echo_zoom before init and each frame and preserves raw reads inside frame equations", () => {
  const { input } = programmableMilk(
    "[preset00]\nfVideoEchoZoom=1.75\nper_frame_init_1=q3=echo_zoom;echo_zoom=9;\nper_frame_1=q1=echo_zoom;echo_zoom=if(frame,1500,-2);q2=echo_zoom;\nper_pixel_1=zoom=1+echo_zoom;",
  );
  const storage = new Float32Array(input.storageFloats);
  for (const tick of [0, 1]) {
    input.fill(tick, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
    expect([...storage.slice(0, 3)]).toEqual([1.75, tick ? 1500 : -2, 1.75]);
    expect(storage[warpVertexStart]).toBe(1);
  }
});

it("reloads echo built-ins each frame and retains the independent echo_orientation variable", () => {
  const { input } = programmableMilk(
    "[preset00]\nfVideoEchoAlpha=0.625\nnVideoEchoOrientation=5\nper_frame_init_1=q6=echo_orientation;echo_orientation=0.5;echo_orient=9;echo_alpha=9;\nper_frame_1=q1=echo_alpha;q2=echo_orient;q3=echo_orientation;echo_alpha=-0.5;echo_orient=2.75;echo_orientation=echo_orientation+1;q4=echo_alpha;q5=echo_orient;\nper_pixel_1=zoom=1+echo_alpha+echo_orient+echo_orientation;",
  );
  const buffer = new Float32Array(input.storageFloats);
  for (const frame of [0, 1]) {
    input.fill(frame, 640, 400, new Float32Array(input.uniformFloats ?? 16), buffer);
    expect([...buffer.slice(0, 6)]).toEqual([0.625, 5, frame + 0.5, -0.5, 2.75, 0]);
    expect(buffer[warpVertexStart]).toBe(1);
  }
});

it("uses projectM's signed orientation remainder for the classic echo draw", () => {
  const display = (mode: number) =>
    programmableMilk("[preset00]\nfVideoEchoAlpha=0.625\nnVideoEchoOrientation=" + mode).stages.at(
      -1,
    )!.code;
  expect(display(-1)).toBe(display(0));
  expect(display(5)).toBe(display(1));
  expect(display(1)).not.toBe(display(2));
});

it("keeps pixel-local EEL state across vertices and frames and samples time before frame equations", () => {
  const preset = readFileSync(
    new URL("../../../verification/fixtures/warp-register-scopes.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(preset);
  const values = new Float32Array(input.storageFloats);
  const uniforms = new Float32Array(4);
  for (let replay = 0; replay < 2; replay++) {
    input.reset();
    for (let tick = 0; tick < 2; tick++) input.fill(tick, 640, 400, uniforms, values);
    for (const [vertex, dx] of [
      [0, 0.826],
      [824, 1.65],
    ] as const) {
      const start = warpVertexStart + vertex * warpVertexStride;
      expect([values[start], values[start + 2], values[start + 10], values[start + 11]]).toEqual([
        2,
        0.25,
        Math.fround(dx),
        Math.fround(0.05),
      ]);
    }
  }
});

it("loads inverse viewport aspects in frame EEL and direct aspects in pixel EEL", () => {
  const preset = readFileSync(
    new URL("../../../verification/fixtures/warp-aspect-contexts.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(preset);
  const values = new Float32Array(input.storageFloats);
  const uniforms = new Float32Array(4);
  for (const [w, h, frameX, frameY, pixelX, pixelY] of [
    [640, 400, 1, Math.fround(1.6), 1, 0.625],
    [400, 640, Math.fround(1.6), 1, 0.625, 1],
    [400, 400, 1, 1, 1, 1],
  ] as const) {
    input.fill(0, w, h, uniforms, values);
    const at = warpVertexStart;
    expect([values[at + 2], values[at + 3], values[at + 10], values[at + 11]]).toEqual([
      frameX,
      frameY,
      pixelX,
      pixelY,
    ]);
  }
});

it("matches the pinned EEL scanner for single ampersand", () => {
  const source = readFileSync(
    new URL("../../../verification/fixtures/eel-ampersand.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(source);
  const values = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), values);
  expect(Array.from(values.subarray(0, 6))).toEqual([1, -1, 0, 2, 2, 0]);
  expect(() => compileEquations("x=1&&2;")).toThrow();
});

it("accepts inclusive fixed shader loops and rejects unproven increments or bounds", () => {
  const compile = (body: string) => translateShader("shader_body {" + body + "}").body;
  expect(compile("int limit=3;float i=0;while(i<=limit){ret+=i/limit;i++;}")).toContain("while");
  for (const body of [
    "int limit=3;float i=0;while(i<=limit){ret+=i;}",
    "float limit=q1;float i=0;while(i<=limit){ret+=i;i++;}",
    "int limit=3;float i=0;while(i<=limit){limit+=1;ret+=i;i++;}",
    "int limit=3;float i=0;while(i<=limit){i=0;ret+=i;i++;}",
    "int limit=1000000;float i=0;while(i<=limit){ret+=i;i++;}",
  ])
    expect(() => compile(body)).toThrow();
});

it("invalidates an outer loop limit when shadowed by a dynamic declaration", () => {
  expect(() =>
    translateShader(
      "float lim; shader_body {lim=3; float lim=q1; float i=0; while(i<=lim){ret+=i;i++;}}",
    ),
  ).toThrow("loop bounds");
});

it("passes native filtered stereo spectrum values to custom wave equations", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nfWaveScale=1\nwavecode_0_enabled=1\nwavecode_0_samples=512\nwavecode_0_bSpectrum=1\nwavecode_0_smoothing=.5\nwave_0_per_point1=x=.5+.5*value1;y=.5+.5*value2;",
  );
  const storage = new Float32Array(scene.input.storageFloats);
  const channels = [new Float32Array(512), new Float32Array(512)] as const;
  const captures = [
    [
      "150df19413ccdf6f8f366fe59ab49b23d6753e4dea7e1c79bed3d3c0615b1c37",
      "df092ba48c8ab51ebb3b1ff463dc249e04cbe2dd50cefee3c4fe2d3303021fb7",
    ],
    [
      "6e2702c58f4ddff795c725ccf4568e1815fa1c1271604905fa538062c61239c8",
      "9ae80140116994f841eba3c612713ff635f5cbb9b7bfc5f9451b435d9c78d596",
    ],
  ];
  for (const [tick, expected] of captures.entries()) {
    scene.input.fill(tick, 640, 640, new Float32Array(4), storage);
    const wave = storage.subarray(borderStart + borderNames.length);
    for (const [lane, channel] of channels.entries()) {
      for (let i = 0; i < channel.length; i++) channel[i] = wave[6 * i + lane]!;
      expect(createHash("sha256").update(channel).digest("hex")).toBe(expected[lane]);
    }
  }
});

it("passes native float sample positions to custom wave point equations", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwavecode_0_enabled=1\nwavecode_0_samples=8\nwave_0_per_point1=x=above(sample,0.42857144);",
  );
  const storage = new Float32Array(scene.input.storageFloats);
  scene.input.fill(0, 640, 400, new Float32Array(4), storage);
  const wave = storage.subarray(borderStart + borderNames.length);
  expect([2, 3, 4].map((index) => wave[6 * index])).toEqual([-1, 1, 1]);
});

it("retains the filtered PCM tail for shifted spiro samples until reset", () => {
  const wave = classicWave({ nwavemode: 2, fwavescale: 128, fwavesmoothing: 0.5 }, () => 0);
  const signal = createAnalysis().update(new Float32Array(1600), 0);
  const frame = { wave_x: 0.5, wave_y: 0.5, wave_a: 1, wave_r: 1, wave_g: 1, wave_b: 1 };
  const vertices = new Float32Array(481 * 6);
  const draw = () => {
    wave.draw(frame, signal, 640, 400, vertices);
    return Math.abs(vertices[448 * 6 + 1]!);
  };
  signal.left[479] = 1;
  expect(draw()).toBe(0.25);
  signal.left.fill(0);
  expect(draw()).toBe(0.125);
  wave.reset();
  expect(draw()).toBe(0);
});

it("carries native NaN translations through intermediate per-pixel assignments", () => {
  const source = readFileSync(
    new URL("../../../verification/fixtures/warp-nan.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(source);
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  const dx = (x: number) => storage[warpVertexStart + (12 * 33 + x) * warpVertexStride + 10];
  expect(dx(8)).toBeNaN();
  expect(dx(16)).toBe(0);
  expect(dx(24)).toBe(0.125);
});

it.each([
  {
    width: 640,
    height: 400,
    vertices: [
      [0, 0, "1.1792476177215576", "-2.582993268966675"],
      [29, 20, "0.9131085872650146", "0.4738512933254242"],
      [30, 3, "0.9926487803459167", "-0.4918091893196106"],
      [5, 23, "0.8949244022369385", "2.44685435295105"],
      [16, 12, "0", "0"],
    ],
  },
  // The shorter side's aspect has no exact float32 at these sizes, so these vertices also need the
  // rounded aspect and both rounded products.
  { width: 401, height: 641, vertices: [[28, 1, "1.029765009880066", "-1.0977199077606201"]] },
  { width: 640, height: 401, vertices: [[5, 1, "0.8958420157432556", "-2.4456262588500977"]] },
] as const)(
  "gives per-pixel equations projectM's float32 mesh radius and angle at $width × $height",
  ({ width, height, vertices }) => {
    // macOS hypotf and atan2f of the float32 aspect-scaled vertex coordinates, and projectM's
    // zero angle at the centre. Each literal is the exact float32 result.
    for (const [column, row, radius, angle] of vertices) {
      const { input } = programmableMilk(
        `[preset00]\nper_pixel_1=dx=rad-(${radius});dy=ang-(${angle});`,
      );
      const storage = new Float32Array(input.storageFloats);
      input.fill(0, width, height, new Float32Array(4), storage);
      const at = warpVertexStart + (row * 33 + column) * warpVertexStride;
      expect([storage[at + 10], storage[at + 11]], `vertex ${column}, ${row}`).toEqual([0, 0]);
    }
  },
);

it("uses native unordered below and above results in per-pixel clamps", () => {
  const state = {};
  compileEquations(
    "t=pow(-1,0.5);left=below(t,1);right=below(1,t);both=below(t,t);same=below(1,1);high=above(t,1);rev=above(1,t);clamp=if(below(t,0.01),0.01,t);",
    undefined,
    true,
  )(state);
  expect(state).toMatchObject({
    left: 1,
    right: 1,
    both: 1,
    same: 0,
    high: 0,
    rev: 0,
    clamp: 0.01,
  });
});

it("evaluates discarded EEL expressions in order without a destination register", () => {
  let calls = 0;
  const state = { q1: 0 };
  compileEquations("t; q1 + sin(1); rand(4); q1=rand(4);", () => ++calls)(state);
  expect(state).toEqual({ q1: 2 });
});

it("translates global matrix and integer declarations through the shader body", () => {
  expect(
    translateShader("float2x2 m=float2x2(1,0,0,1); int k; shader_body { k=2; ret=mul(uv,m).x*k; }")
      .body,
  ).toContain("mat2x2f");
});

it("resolves unfiltered random image slots from the bundled single-image catalogue", () => {
  const random = translateShader(
    "sampler sampler_rand00; sampler sampler_rand15; shader_body {ret=tex2D(sampler_rand00,uv)+tex2D(sampler_rand15,uv);}",
  );
  const named = translateShader(
    "sampler sampler_cells; shader_body {ret=tex2D(sampler_cells,uv)+tex2D(sampler_cells,uv);}",
  );
  expect(random).toEqual(named);
});

it("uses the native composite fallback when sampler removal erases a referenced declaration", () => {
  const body = "shader_body {\n// high quality sampler\nfloat a=0.5;\nret=a;\n}";
  const pass = "shader_body {ret=tex2D(sampler_main,uv).xyz;}";
  expect(translateShader(body)).toEqual(translateShader(pass));
  expect(translateShader(body.replace("sampler\n", "sampler.\n")).body).toContain("m_a");
});

it("keeps immutable scalar shader initializers read-only", () => {
  expect(translateShader("shader_body {const float k=0.25;ret=k;}").body).toContain("let m_k");
  expect(() => translateShader("shader_body {const float k=1;k=2;ret=k;}")).toThrow();
});

it("treats unregistered wave-prefixed equation names as preset-local variables", () => {
  const scene = programmableMilk("[preset00]\nper_frame_1=wave_myster=0.375;q1=wave_myster;");
  const data = new Float32Array(scene.input.storageFloats);
  scene.input.fill(0, 640, 400, new Float32Array(scene.input.uniformFloats ?? 16), data);
  expect(data[0]).toBe(0.375);
});

it("applies projectM shader absolute-domain conversions after width conversion", () => {
  const body = translateShader(
    "shader_body {float v=-0.5;ret=float3(sqrt(v),pow(v,3),rsqrt(v))+log(v);}",
  ).body;
  for (const fn of ["sqrt", "pow", "inverseSqrt", "log"]) expect(body).toContain(fn + "(abs(");
});

it("resolves identifier aliases and literal conditional shader branches", () => {
  const source =
    "#define MyGet GetPixel\nshader_body {\n#if 1\nret=MyGet(uv);\n#else\nret=missing;\n#endif\n}";
  expect(translateShader(source)).toEqual(translateShader("shader_body {ret=GetPixel(uv);}"));
  expect(() => translateShader("#if 1\nshader_body {ret=0;}")).toThrow();
});

it("accepts native HLSL vector type and 3D sampler spellings", () => {
  const source =
    "sampler2D sampler_fw_lichen;;shader_body {double3 a=tex3d(sampler_noisevol_hq,float3(uv,0));ret=cross(a,ret);}";
  expect(translateShader(source).body).toContain("cross");
});

it("keeps the first numbered equation and accepts native space-delimited entries", () => {
  const source = "[preset00]\nper_frame_1 q1=7;\nwavecode_0_\nper_frame_1=q1=8;";
  const scene = programmableMilk(source);
  const data = new Float32Array(scene.input.storageFloats);
  scene.input.fill(0, 640, 400, new Float32Array(scene.input.uniformFloats ?? 16), data);
  expect(data[0]).toBe(7);
});

it("permits local writes to interpolated polar coordinates in a fragment", () => {
  const scene = programmableMilk("[preset00]\ncomp_1=`shader_body { rad=pow(rad,0.5);ret=rad; }");
  expect(compositeStage(scene.stages).code).toContain("var m_rad=v.polar.x;");
  expect(compositeStage(scene.stages).code).not.toContain(").;");
});

it("proves bounded counted loops from local constants in either direction", () => {
  const shader =
    "int bound, unused; shader_body {bound=2; float n=bound; while(n>=0){ret+=n;n--;} for(n=1;n<=bound;n++){ret+=n;} }";
  const body = translateShader(shader).body;
  expect(body).toContain("m_n -= 1;");
  expect(body).toContain("m_n += 1;");
  for (const loop of ["while(n>=0){ret+=n;n++;}", "for(n=0;n<=40;n++){ret+=n;}"])
    expect(() => translateShader("shader_body {float n=1;" + loop + "}")).toThrow();
});

it("bounds per-frame evaluator work by executable tokens", () => {
  const code = "x=" + "sin(".repeat(65) + "sample" + ")".repeat(65);
  const nested = "x=" + "(".repeat(140) + "7" + ")".repeat(140);
  const state = { sample: 0.1, x: 0 };
  compileEquations(code)(state);
  compileEquations(nested)(state);
  expect(state.x).toBe(7);
  expect(() => compileEquations("x=" + "sample+".repeat(300) + "0")).toThrow();
});

it("restores a shader global after an inner declaration shadows it", () => {
  const result = translateShader(
    "float2 p; shader_body {if(q1>0){const float p=.5;ret*=p;}p=uv;ret.xy=p;}",
  );
  expect(result.body).toContain("let m_p:f32");
  expect(() => translateShader("shader_body {{float p;float p;}}")).toThrow("Duplicate");
});

it("uses the native rotation default for a bare sign and retains the first key", () => {
  expect(() => programmableMilk("[preset00]\nrot=-\nrot=1\nper_frame_1=q1=rot;")).not.toThrow();
});

it("replays the native stage fallback for scalar lists in a vector array constructor", () => {
  const source = "const float4 offsets[1]={1,2,3,4}; shader_body {ret=offsets[0].xyz;}";
  expect(translatePresetStage(source, "comp")).toEqual(
    translateShader("shader_body {ret=tex2D(sampler_main,uv).xyz;}", "comp"),
  );
  expect(translatePresetStage(source, "warp")).toBeUndefined();
  expect(() =>
    translatePresetStage(source.replace("1,2,3,4", "float4(1,2,3,4)"), "warp"),
  ).toThrow();
});

it("retains projectM's priority reset after a grouped constructor expression", () => {
  const shader = (rhs: string) => translateShader("shader_body { ret.xy=2*" + rhs + "-0.1; }").body;
  expect(shader("(float2(.2,.3)+.1)")).toMatch(/\* \( .* - 0.1 \)/);
  expect(shader("(float2(.2,.3))")).not.toMatch(/\* \( .* - 0.1 \)/);
});

it("distinguishes an unwritten shader phase from an explicit zero before its first cosine", () => {
  const shader = (before: string) =>
    translateShader("float2 p; shader_body {" + before + "p=.25*cos(7*p)+.4*uv;ret.xy=p;}").body;
  expect(shader("")).not.toContain("cos (");
  for (const before of ["p=0;", "p.x=0;", "if(q1>0){p=uv;}"])
    expect(shader(before)).toContain("cos (");
});

it("shares the composite uv names across reads and writes and preserves separate warp inputs", () => {
  const source = "shader_body {uv+=.25;ret.xy=uv_orig;}";
  expect(translateShader(source, "comp").body).toBe(
    translateShader(source.replace("uv_orig", "uv"), "comp").body,
  );
  expect(translateShader(source, "warp").body).toContain("m_uv_orig");
  expect(translateShader("shader_body {uv_orig.x=.75;ret.xy=uv;}", "comp").body).toContain(
    "m_uv.x",
  );
});

it("distinguishes a raw blur texture sample from its decoded RGB helper", () => {
  const result = translateShader("shader_body {ret=tex2D(sampler_blur2,uv).aaa+GetBlur2(uv);}");
  expect(result.blurLevels).toEqual([2]);
  expect(result.body).toContain("sampleRawBlur2");
  expect(result.body).toContain("sampleBlur2");
});

it("binds the shader frame and the dimensions of the cells texture", () => {
  const result = translateShader("float4 texsize_cells; shader_body {ret=frame*texsize_cells.z;}");
  expect(result.body).toContain("m_frame");
  expect(result.body).toContain("256");
});

it("bounds scoped literal for counters and validates discarded integer-vector declarations", () => {
  expect(() => translateShader("shader_body {for(int i=0;i<2;i++){ret+=i;}}")).not.toThrow();
  expect(() => translateShader("shader_body {for(int i=0;i<33;i++){ret+=i;}}")).toThrow();
  expect(() => translateShader("shader_body {for(int i=0;i<2;i++){i=1;}ret=0;}")).toThrow();
  expect(() => translateShader("shader_body {for(int i=0;i<2;i++){ret+=i;}ret+=i;}")).toThrow();
  expect(() => translateShader("shader_body {int2 p=(texsize.xy*uv)%2;ret=uv.x;}")).not.toThrow();
  expect(() => translateShader("shader_body {int2 p=unknown;ret=uv.x;}")).toThrow();
});

it("uses the reference composite when a filtered random descriptor is empty or integer mult0 fails to compile", () => {
  const fallback = translatePresetStage("shader_body {ret=GetPixel(uv);}", "comp")?.body;
  for (const source of [
    "sampler sampler_rand02_cloud; shader_body {ret=tex2D(sampler_rand02_cloud,uv).xyz;}",
    "int mask; shader_body {mask=(uv.x>=0)*(uv.y<=1);ret=mask;}",
  ])
    expect(translatePresetStage(source, "comp")?.body).toBe(fallback);
});

it("draws each overlapping shape's outline before the next fill with fixed side counts", () => {
  const { stages, input } = programmableMilk(
    "[preset00]\nshapecode_0_enabled=1\nshapecode_0_num_inst=2\nshapecode_0_sides=4\n" +
      "shapecode_0_border_a=1\nwarp_1=`shader_body {ret=0.;}\ncomp_1=`shader_body {ret=GetPixel(uv);}",
  );
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  const ranges = stages.filter((stage) => stage.vertexRange);
  expect(ranges.map((stage, i) => stage.vertexRange!.count(storage, Math.floor(i / 2)))).toEqual([
    12, 24, 12, 24,
  ]);
  expect(ranges[0]).toBe(ranges[2]);
  expect(ranges[1]).toBe(ranges[3]);
});

it("carries signed infinity through frame registers into the following color equation", () => {
  const state = { zero: 0, ob_b: 0, ib_b: 0 };
  compileEquations("ob_b=-1.81535745*log10(zero)+.6;ib_b=1-ob_b;")(state);
  expect(state.ob_b).toBe(Infinity);
  expect(state.ib_b).toBe(-Infinity);
});

it("preserves thick wave draw order across consecutive and separated slots", () => {
  const waves = [1, 1, 0, 1].map((thick, i) =>
    [`wavecode_${i}_enabled=1`, `wavecode_${i}_bDrawThick=${thick}`].join("\n"),
  );
  const scene = programmableMilk(["[preset00]", "fWaveAlpha=0", ...waves].join("\n"));
  const target = "target:custom-lines";
  expect(scene.stages.slice(2, -1).map((s) => [s.read, s.target, !!s.loadIntermediate])).toEqual([
    ["current", target, false],
    ["none", target, true],
    ["none", target, true],
    [target, "history", false],
    ["none", "history", false],
    ["current", target, false],
    ["none", target, true],
    [target, "history", false],
  ]);
});

it("rounds a vector product before accumulating it into texture coordinates", () => {
  const body = translateShader(
    "shader_body {float3 n=float3(uv,1); uv+=n*.01; ret=tex2D(sampler_main,uv);}",
  ).body;
  expect(body).toContain("m_uv += roundedUvOffset(");
  expect(translateShader("shader_body {uv+=float2(.1,.2);ret=uv.x;}").body).not.toContain(
    "roundedUvOffset",
  );
});

it("regroups a constant less two sampled terms as projectM does", () => {
  const lower = (statement: string) =>
    translateShader("shader_body {ret.z=GetPixel(uv).z*0.95;" + statement + "}", "warp").body;
  const sampled = "GetBlur3(uv-floor(uv)).x-tex2D(sampler_main,uv).y*0.05";
  expect(lower("ret.z+=0.03-" + sampled + ";")).toContain(
    "m_ret.z = roundedScalar(m_ret.z + 0.03) - roundedScalar(sampleBlur3 ( m_uv - floor ( m_uv ) ) . x + roundedProduct1(sampleMain ( m_uv ) . y * 0.05));",
  );
  // projectM keeps the measured order for one subtraction and for interpolated operands.
  for (const kept of [
    "ret.z+=0.006-GetBlur3(uv).x*5;",
    "ret.z+=0.03-uv.y-uv_orig.x*0.05;",
    "ret.z+=0.03-uv.y-tex2D(sampler_main,uv).y*0.05;",
    "ret.z+=uv.x-" + sampled + ";",
    "ret.z=0.03-" + sampled + ";",
    "ret.z+=0.03-" + sampled + "-GetBlur2(uv).y;",
    "ret+=0.03-GetBlur3(uv)-tex2D(sampler_main,uv)*0.05;",
  ])
    expect(lower(kept)).not.toContain("roundedScalar");
});

it("rounds a sum that ends with a literal before a term without one is added to it", () => {
  const lower = (statements: string) =>
    translateShader("shader_body {" + statements + "ret=GetPixel(uv);}", "warp").body;
  // projectM adds 0.5 before the offset; Metal would otherwise fold 0.5 into the offset.
  expect(lower("float2 a=(uv-0.5)*float2(-1,-1)+0.5+texsize.zw;")).toContain(
    "var m_a:vec2f = vec2f(roundedUvOffset(( m_uv - 0.5 ) * vec2f ( - 1 , - 1 ) + 0.5) + m_texsize . zw);",
  );
  // A local holding such a sum is rounded where a later statement adds to it.
  const mirrored = lower(
    "float2 m=(uv-0.5)*float2(-1,-1)+0.5;float2 n=m+texsize.zw;float d=m.x-uv.y;",
  );
  expect(mirrored).toContain("var m_m:vec2f = vec2f(( m_uv - 0.5 ) * vec2f ( - 1 , - 1 ) + 0.5);");
  expect(mirrored).toContain("var m_n:vec2f = vec2f(roundedUvOffset(m_m) + m_texsize . zw);");
  expect(mirrored).toContain("var m_d:f32 = roundedScalar(m_m . x) - m_uv . y;");
  expect(lower("float s=uv.x-0.3;s+=uv.y;")).toContain("m_s = roundedScalar(m_s) + (m_uv . y);");
  expect(lower("float s=0;s=uv.x-0.3;s-=uv.y;")).toContain(
    "m_s = roundedScalar(m_s) - (m_uv . y);",
  );
  expect(lower("float3 c=GetPixel(uv)*2+1-uv.x;")).toContain(
    "roundedRgb(sampleMain ( m_uv ) * 2 + 1) - m_uv . x",
  );
  expect(lower("float4 q=float4(uv,uv)-1;q+=uv.x;")).toContain(
    "m_q = roundedVec4(m_q) + (m_uv . x);",
  );
  // projectM folds two literals in one sum, as in `(a - 0.5) + (b - 0.5)`, so those stay unrounded.
  for (const kept of [
    "float b=0.5+uv.x+uv.y;",
    "float b=uv.x*2+uv.y;",
    "float b=uv.x;b+=uv.y+0.5;",
    "float b=(uv.x+0.5)*2;",
    "int i=int(uv.x)+1+2;",
    "float b=uv.x-0.3;",
    "float b=uv.x-0.3+0.5;",
    "float b=(uv.x-0.3)+(uv.y-0.7);",
    "float b=uv.x-0.3;b+=uv.y-0.7;",
    "float3 n=GetPixel(uv)-0.5;n+=GetPixel(uv*2)-0.5;",
    "float b=uv.x-0.3;b=uv.y;float c=b+uv.x;",
    "float b=uv.x-0.3;b*=2;float c=b+uv.x;",
    "float2 b=uv-0.3;b.x=uv.y;float2 c=b+uv;",
    "float2 b=uv;b.x=uv.y-0.3;float2 c=b+uv;",
    "float b=uv.x;if(uv.y>0.5){b=uv.x-0.3;}float c=b+uv.y;",
  ])
    expect(lower(kept), kept).not.toMatch(/rounded(?:Scalar|UvOffset|Rgb|Vec4)\(/);
});

it("smooths every custom wave in projectM's SmoothWave order", () => {
  const ordered = "let triple=fma(vec2f(1.15),next,pair);";
  // projectM smooths custom-wave points before it draws them as dots, thin lines or thick lines.
  for (const [topology, instances] of [
    ["point-list", 1],
    ["line-strip", 1],
    ["line-strip", 4],
  ] as const)
    expect(geometryStage(0, 8, topology, true, "custom", instances).code).toContain(ordered);
  // Classic waveform smoothing was not measured against this order.
  expect(geometryStage(0, 8, "point-list", true, "smoothed", 4).code).not.toContain(ordered);
});

it("snaps wave dots to projectM's native point cells", () => {
  // Measured against projectM on 54,324 isolated dots placed within a few float32 ulps of
  // 1/256-pixel ties: the column rounds x*w/2 and then +w/2 and rounds a tie up; the row
  // rounds y*h/2+h/2 once, counted from the top, and rounds a tie down.
  const snap = [
    "let scaled=p.pos.x*half.x;",
    "let pixel=vec2f(select(scaled,0.,bitcast<u32>(scaled)==0x80000000u)+half.x,fma(-p.pos.y,half.y,half.y));",
    "let subpixel=vec2f(floor(pixel.x*256.+.5),ceil(pixel.y*256.-.5))/256.;",
    "let cell=vec2f(ceil(subpixel.x)-1.,floor(subpixel.y));",
  ].join("\n ");
  for (const wave of ["custom", "smoothed"] as const) {
    const code = geometryStage(0, 8, "point-list", true, wave).code;
    expect(code, wave).toContain(snap);
    expect(code, wave).not.toContain("round(pixel*256.)");
  }
  // Lines keep their own tie rules.
  expect(geometryStage(0, 8, "line-strip", true, "custom").code).not.toContain(snap);
});

it("rounds a cosine before a literal scales it", () => {
  const lower = (statements: string) =>
    translateShader("shader_body {" + statements + "ret=GetPixel(uv);}", "comp").body;
  // projectM multiplies the rounded cosine; Metal would otherwise fold the literal into it.
  expect(lower("float2 a=.3*cos(uv*2+1.7);")).toContain(
    "var m_a:vec2f = vec2f(.3 * roundedUvOffset(cos ( m_uv * 2 + 1.7 )));",
  );
  expect(lower("float a=cos(uv.x)*.3;")).toContain(
    "var m_a:f32 = roundedScalar(cos ( m_uv . x )) * .3;",
  );
  expect(lower("float3 a=.3*cos(GetPixel(uv));")).toContain(".3 * roundedRgb(cos (");
  // A sine, a varying factor, a sum and a quotient matched projectM unrounded.
  for (const kept of [
    "float2 a=.3*sin(uv*2+1.7);",
    "float2 a=uv.yx*cos(uv*2+1.7);",
    "float2 a=cos(uv*2+1.7)+.3;",
    "float2 a=cos(uv*2+1.7)/3;",
    "float2 a=.3*sqrt(uv+1.7);",
  ])
    expect(lower(kept), kept).not.toMatch(/rounded(?:Scalar|UvOffset|Rgb|Vec4)\(/);
});

it("rounds a product before adding it to a term that varies", () => {
  const lower = (statements: string) =>
    translateShader(
      "shader_body {float2 g=GetPixel(uv*.37).xy;" + statements + "ret=GetPixel(uv);}",
      "warp",
    ).body;
  // projectM rounds the product first; Metal would otherwise fuse it into the sum.
  expect(lower("float2 c=uv+g*texsize.zw;")).toContain(
    "var m_c:vec2f = vec2f(m_uv + roundedProduct2(m_g * m_texsize . zw));",
  );
  expect(lower("float2 c=g*texsize.zw-uv;")).toContain(
    "var m_c:vec2f = vec2f(roundedProduct2(m_g * m_texsize . zw) - m_uv);",
  );
  expect(lower("float2 c=uv*0.9+g*texsize.zw;")).toContain(
    "vec2f(roundedProduct2(m_uv * 0.9) + roundedProduct2(m_g * m_texsize . zw));",
  );
  expect(lower("float2 c=uv*g*texsize.zw+uv;")).toContain(
    "vec2f(roundedProduct2(m_uv * m_g * m_texsize . zw) + m_uv);",
  );
  expect(lower("float s=uv.x*g.x+uv.y;")).toContain(
    "var m_s:f32 = roundedProduct1(m_uv . x * m_g . x) + m_uv . y;",
  );
  expect(lower("float3 t=GetPixel(uv)*0.6+GetBlur1(uv)*0.4;")).toMatch(
    /roundedProduct3\(sampleMain \( m_uv \) \* 0\.6\) \+ roundedProduct3\(sampleBlur1 \( m_uv \) \* 0\.4\)/,
  );
  // A compound sum adds the product to the variable.
  expect(lower("float2 v=uv;v+=g*texsize.zw;")).toContain(
    "m_v += roundedProduct2(m_g * m_texsize . zw);",
  );
  expect(lower("float v=uv.x;v-=g.x*uv.y;")).toContain(
    "m_v -= roundedProduct1(m_g . x * m_uv . y);",
  );
  // projectM fuses a product with a constant term, as Metal does, and keeps a product of constants.
  for (const kept of [
    "float2 c=uv*g+0.25;",
    "float2 c=(uv-0.5)*float2(-1,-1)+0.5;",
    "float2 c=uv*g;",
    "float c=2*3+uv.x;",
    "float2 v=uv;v*=g;",
    "float2 v=uv;v+=g+uv;",
    "float2 v=uv;v+=0.5*0.25;",
    "float c=uv.x*2<uv.y;",
  ])
    expect(lower(kept), kept).not.toContain("roundedProduct");
});

it("rounds both parts of the measured warp coordinate accumulation", () => {
  const body = translateShader(
    "shader_body {uv.y+=abs(float3(uv,0)*.01)+bass_att*.01;ret=GetPixel(uv*.95+GetBlur1(uv)*.1);}",
    "warp",
  ).body;
  expect(body).toContain("m_uv.y = roundedScalar(m_uv.y + roundedScalar(");
  expect(body).toContain("sampleMain ( roundedUvOffset(m_uv * .95)");
  expect(body).toContain("+ roundedUvOffset((sampleBlur1 ( m_uv ) * .1).xy)");
  // Negating the whole sum also negates its final scalar term.
  const negated = translateShader(
    "shader_body {uv.y+=-(abs(float3(uv,0)*.01)+bass_att*.01);ret=uv.y;}",
    "warp",
  ).body;
  expect(negated).not.toContain("roundedScalar");
});
