import { displayPasses } from "./classic-display";
import { classicWave } from "./classic-wave";
import fc from "fast-check";
import { createAnalysis, fillFixture } from "@widmo/audio";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { compileEquations } from "./eel";
import { importMilk } from "./import-milk";
import { translatePresetStage, translateShader } from "./milk-shader";
import { geometryStage, motionGrid, motionStage, outlineStage } from "./legacy-gpu";
import shapeCorners from "./shape-corners.golden.json";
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
  it("joins numbered equation lines with nothing between them, as MilkDrop 2 does", () => {
    // MilkDrop 2 strips each line's comment and removes its own separator between the numbered
    // lines, so a name split across two lines is one name. projectM joins the lines with a
    // newline and rejects the preset. Eleven originals split a name this way.
    const preset = [
      "PSVERSION_COMP=2",
      "[preset00]",
      "per_frame_1=is_beat=7;beat=3; // seven, not three",
      "per_frame_2=q1=is_",
      "per_frame_3=beat*2;",
      "comp_1=`shader_body {ret=q1;}",
    ].join("\n");
    const q1 = (source: string) => {
      const { input } = programmableMilk(source);
      const storage = new Float32Array(input.storageFloats);
      input.fill(0, 640, 400, new Float32Array(input.uniformFloats ?? 16), storage);
      return storage[0];
    };
    expect(q1(preset)).toBe(14);
    expect(q1(preset.replace("is_\nper_frame_3=beat", "is_beat\nper_frame_3="))).toBe(14);
    // A space left before a comment still ends the name.
    expect(() => importMilk(preset.replace("q1=is_", "q1=is_ // split"))).toThrow(
      "Unexpected equation token beat",
    );
    // A shader's lines keep their line ends, so its comment stops at the end of its line.
    const shader = "comp_1=`shader_body { // show q1\ncomp_2=`ret=q1;}";
    expect(q1(preset.replace("comp_1=`shader_body {ret=q1;}", shader))).toBe(14);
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
import { legacyGeometry } from "./legacy-geometry";
import { legacyPreset } from "./legacy-preset";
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
  // The line is drawn between two row flips, in the frame projectM rasterizes it in.
  expect(scene.stages.map((s) => [s.read, s.target])).toEqual([
    ["previous", "target:warp"],
    ["target:warp", "history"],
    ["current", "target:flipped-rows"],
    ["none", "target:flipped-rows"],
    ["target:flipped-rows", "history"],
    ["current", "screen"],
  ]);
  expect(data).toContain(0.75);
});

it("darkens the center with projectM's triangle fan, on the rows projectM rasterizes", () => {
  // The fan's interpolated alpha decides which pixels land on a half level, so it is drawn
  // between two row flips, before the borders.
  const passes = (text: string) =>
    programmableMilk("[preset00]\nfWaveAlpha=0\n" + text).stages.map((s) => [
      s.read,
      s.target,
      s.vertices,
    ]);
  const centered = [
    ["previous", "target:warp", 32 * 24 * 6],
    ["target:warp", "history", 3],
    ["current", "target:flipped-rows", 3],
    ["none", "target:flipped-rows", 12],
    ["target:flipped-rows", "history", 3],
    ["none", "history", 48],
    ["current", "screen", 4],
  ];
  expect(passes("bDarkenCenter=1")).toEqual(centered);
  expect(passes("per_frame_1=darken_center=1;")).toEqual(centered);
  expect(passes("ob_size=0.1\nob_a=1")).toEqual([
    ["previous", "target:warp", 32 * 24 * 6],
    ["target:warp", "history", 3],
    ["none", "history", 48],
    ["current", "screen", 4],
  ]);
});

it("draws the classic composite in projectM's passes and gamma redraws", () => {
  // VideoEcho draws the image once, then redraws it while the gamma lasts, the last time with
  // what is left; with a video echo it does so for each of the two images, weighted by the
  // echo alpha, and ignores a gamma below one.
  const f = Math.fround;
  expect(displayPasses(1, 0.5)).toEqual([
    { mix: 0.5, gamma: 1 },
    { mix: 0.5, gamma: 1 },
  ]);
  expect(displayPasses(2.5, 0.25)).toEqual([
    { mix: 0.75, gamma: 1 },
    { mix: 0.75, gamma: 1 },
    { mix: 0.75, gamma: 0.5 },
    { mix: 0.25, gamma: 1 },
    { mix: 0.25, gamma: 1 },
    { mix: 0.25, gamma: 0.5 },
  ]);
  expect(displayPasses(0.5, 0.5)).toEqual([
    { mix: 0.5, gamma: 1 },
    { mix: 0.5, gamma: 1 },
  ]);
  expect(displayPasses(2, 0)).toEqual([
    { mix: 1, gamma: 1 },
    { mix: 1, gamma: 1 },
  ]);
  expect(displayPasses(1.8, 0)).toEqual([
    { mix: 1, gamma: 1 },
    { mix: 1, gamma: f(f(1.8) - 1) },
  ]);
  expect(displayPasses(0.5, 0)).toEqual([{ mix: 1, gamma: 0.5 }]);
  // A gamma a hair past a whole number is that many full draws, the last one slightly brighter.
  expect(displayPasses(3.00005, 0)).toEqual([
    { mix: 1, gamma: 1 },
    { mix: 1, gamma: 1 },
    { mix: 1, gamma: f(f(3.00005) - 2) },
  ]);
});

it("draws smoothed classic lines in projectM's flipped frame", () => {
  // projectM rasterizes into a framebuffer whose rows run the other way, so a line sample
  // exactly on a row boundary lights the other row. Measured on 120 frames of a circle line.
  for (const instances of [1, 4]) {
    const line = geometryStage(0, 8, "line-strip", false, "smoothed", instances);
    expect(line).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
    expect(line.code).toContain("p.pos.y=-p.pos.y;return p;}");
  }
  // Mode 7's two lines follow the same rule, thin or thick. At frame 4 of Goody - Vertigo a
  // thick double line stepped down a row one column early under a separate row bias.
  for (const bwavethick of [0, 1]) {
    let next = 0;
    const { stages } = classicWave({ nwavemode: 7, bwavethick }, (n) => (next += n) - n);
    expect(stages).toHaveLength(2);
    for (const stage of stages) {
      expect(stage).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
      expect(stage.code).not.toContain("waveformRasterY");
    }
  }
  // Centered-spiro lines follow the same rule. At frames 35, 41, 47, 53 and 59 of martin - gentle
  // happiness, a segment crossed a pixel row through the corner of two pixels' diamonds and lit
  // the other column under Widmo's own row and corner biases.
  for (const instances of [1, 4]) {
    const spiro = geometryStage(0, 8, "line-strip", true, "centered-spiro", instances);
    expect(spiro).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
    expect(spiro.code).toContain("p.pos.y=-p.pos.y;return p;}");
    expect(spiro.code).not.toMatch(/waveformRasterY|relative\.x/);
  }
  // Derivative lines follow the same rule, thin or thick, with no vertex moved off a row
  // boundary. At frame 1 of Machine Code (Relief Block Mix), a vertex moved 1/256 of a pixel
  // past a boundary tilted its segment into the next row a column early.
  for (const instances of [1, 4]) {
    const line = geometryStage(0, 8, "line-strip", false, "derivative-line", instances);
    expect(line).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
    expect(line.code).toContain("p.pos.y=-p.pos.y;return p;}");
    expect(line.code).not.toContain("round(row)");
  }
  // Dots snap to measured cells, and derivative dots keep their own row rule.
  for (const [topology, wave] of [
    ["point-list", "smoothed"],
    ["point-list", "centered-spiro"],
    ["point-list", "derivative-line"],
  ] as const) {
    const stage = geometryStage(0, 8, topology, false, wave);
    expect(stage, wave).toMatchObject({ target: "history", loadIntermediate: false });
    expect(stage.code, wave).not.toContain("p.pos.y=-p.pos.y;");
  }
  expect(geometryStage(0, 8, "point-list", false, "derivative-line", 4).code).toContain(
    "round(row)",
  );
});

it("draws custom-wave lines in projectM's flipped frame, thin or thick", () => {
  // A thin custom line whose samples sit on a row boundary lights the other row in projectM.
  // On 120 frames of Psychotic Roulette's beat wave drawn alone, Widmo's rows differed at 31
  // frames and projectM's flipped rows at none.
  for (const additive of [false, true])
    for (const instances of [1, 4]) {
      const line = geometryStage(0, 8, "line-strip", additive, "custom", instances);
      expect(line).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
      expect(line.code).toContain("p.pos.y=-p.pos.y;return p;}");
    }
  // Custom-wave dots snap to the measured native cells instead.
  const dots = geometryStage(0, 8, "point-list", false, "custom");
  expect(dots).toMatchObject({ target: "history", loadIntermediate: false });
  expect(dots.code).not.toContain("p.pos.y=-p.pos.y;");
});

it("fills an untextured shape on the rows projectM rasterizes", () => {
  // A fan's interpolated colour lands on a half level at single pixels, and the row decides
  // which way it rounds. On 120 frames of shifter - liquid circuitry's additive shape, drawn
  // alone, Widmo's rows differed at 17 pixels by one level and projectM's at none.
  for (const additive of [false, true]) {
    const fill = geometryStage(0, 9, "triangle-list", additive);
    expect(fill).toMatchObject({ target: "target:flipped-rows", loadIntermediate: true });
    expect(fill.code).toContain("p.pos.y=-p.pos.y;return p;}");
  }
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_additive=1",
  );
  expect(scene.stages.map((s) => [s.read, s.target])).toEqual([
    ["previous", "target:warp"],
    ["target:warp", "history"],
    ["current", "target:flipped-rows"],
    ["none", "target:flipped-rows"],
    ["target:flipped-rows", "history"],
    ["none", "history"],
    ["current", "screen"],
  ]);
});

it.each([
  ["thickoutline=1", 1, 4],
  ["thickOutline=1", 4, 4],
  ["thickoutline=1\nshapecode_0_thickOutline=0", 1, 4],
  ["thickoutline=0\nshapecode_0_thickOutline=1", 4, 1],
  ["thickOutline=-1", 1, 4],
  ["thickOutline=0.9", 1, 4],
])("selects shape outline copies for %s", (setting, authentic, replay) => {
  const source =
    "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_textured=1\nshapecode_0_" +
    setting;
  expect(programmableMilk(source).stages[5]?.instances).toBe(authentic);
  expect(
    programmableMilk(source, undefined, undefined, "projectm-4.1.3").stages[5]?.instances,
  ).toBe(replay);
});

it("samples prior feedback for a textured polygon and repeats its thick outline", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_textured=1\nshapecode_0_thickOutline=1\nshapecode_0_tex_zoom=2",
  );
  expect(scene.stages[1]).toMatchObject({ target: "history", read: "target:warp" });
  expect(scene.stages[3]).toMatchObject({
    target: "target:flipped-rows",
    read: "previous",
    addressMode: "repeat",
  });
  expect(scene.stages[3]?.code).toContain("@binding(11) var shapeSampler:sampler");
  expect(scene.stages[3]?.code).toContain("textureSampleLevel(mainImage,shapeSampler,v.uv,0.)");
  expect(scene.stages[5]?.instances).toBe(4);
});

it("uses 4.1.8 signed AND after arithmetic, including nested expressions", () => {
  const state = Object.create(null);
  compileEquations(
    "a=7&3;b=-7.9&3.4;c=7&0;d=1+7&3;e=2*7&3;f=8&3&2;g=max(4294967297.0&-2,1);h=(3&2)+1;",
  )(state);
  expect(state).toMatchObject({ a: 3, b: 1, c: 0, d: 0, e: 2, f: 0, g: 4294967296, h: 3 });
});

it("uses strict 4.1.8 comparison and division boundaries", () => {
  const state = Object.create(null);
  compileEquations("a=equal(-1e-6,0);b=equal(0,1e-5);c=bnot(-1e-5);d=1/-1e-6;e=1e-5/1e-5;")(state);
  expect(state).toMatchObject({ a: 1, b: 0, c: 0, d: 0, e: 1 });
});

it("uses 4.1.8 real domain rules for roots, powers, logs and inverse trig", () => {
  const state = Object.create(null);
  compileEquations(
    "a=sqrt(-4);b=pow(-2,.5);c=pow(-2,3);d=pow(1e-6,-1);e=log(0);f=log10(-1);g=asin(-2);h=acos(2);",
  )(state);
  expect(state).toMatchObject({ a: 2, b: 0, c: -8, d: 0, e: 0, f: 0, g: 0, h: 0 });
});

it("evaluates boolean functions at MilkDrop's tolerance and integer remainder", () => {
  const state = Object.create(null);
  compileEquations("x=band(-1,bor(bnot(0),bnot(0.000001)));y=3*2%5;z=bnot(0.000001);")(state);
  expect(state.x).toBe(1);
  expect(state.y).toBe(6);
  expect(state.z).toBe(1);
  compileEquations("z=bnot(0.000001);", undefined, "projectm-4.1.3")(state);
  expect(state.z).toBe(0);
});

it("distinguishes integer literals from floating operands before waveform remainder", () => {
  const state = Object.create(null);
  compileEquations("a=0983624912364;b=58652340875;c=58652340875.0;d=1e10;")(state);
  expect(state).toMatchObject({ a: 77401580, b: -1477201269, c: 58652340875, d: 10000000000 });
});

it("preserves wide equation remainder in Authentic without narrowing the result", () => {
  const state = Object.create(null);
  compileEquations(
    "a=983624912364.0%10000000;b=5000000000.0%7000000000.0;c=-1e21%7;d=1e21%7;e=asin(2)%7;f=(0-10)%5;",
  )(state);
  expect(state).toMatchObject({ a: 4912364, b: 5000000000, c: -1, d: 0, e: 0, f: 0 });
});

it("converts remainder operands to 32-bit integers in 4.1.3 replay", () => {
  const state = Object.create(null);
  compileEquations(
    "a=3000000000%10000000;b=(0-3000000000)%10000000;c=2500000000%3000000000;" +
      "d=asin(2)%7;e=(0-10)%5;f=7.9%(0-3);g=(0-7.9)%3;",
    undefined,
    "projectm-4.1.3",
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

it("masks first-frame overlays only for active blur references in Authentic", () => {
  const masks = (
    warpLine: string,
    compLine = "",
    profile: "authentic" | "projectm-4.1.3" = "authentic",
  ) => {
    const scene = programmableMilk(
      "[preset00]\nfWaveAlpha=0\nwarp_1=`shader_body {\nwarp_2=`" +
        warpLine +
        "\nwarp_3=`ret=GetPixel(uv);}\ncomp_1=`shader_body {\ncomp_2=`" +
        compLine +
        "\ncomp_3=`ret=GetPixel(uv);}",
      undefined,
      undefined,
      profile,
    );
    const data = new Float32Array(scene.input.storageFloats);
    const uniforms = new Float32Array(scene.input.uniformFloats ?? 16);
    scene.input.fill(0, 640, 400, uniforms, data);
    const first = data[32];
    scene.input.fill(1 / 60, 640, 400, uniforms, data);
    return [first, data[32]];
  };
  expect(masks("// nothing here")).toEqual([1, 1]);
  for (const line of [
    "// GetBlur1",
    "/* GetBlur3 */",
    "// sampler_blur2;",
    "// texsize_BLUR1.xy",
  ]) {
    expect(masks(line)).toEqual([1, 1]);
    expect(masks(line, "", "projectm-4.1.3")).toEqual([0, 1]);
  }
  expect(masks("", "// GetBlur2")).toEqual([1, 1]);
  expect(masks("", "// GetBlur2", "projectm-4.1.3")).toEqual([0, 1]);
  expect(masks("float3 a=GetBlur1(uv);")).toEqual([0, 1]);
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

it("draws motion vectors on projectM's rows before warp, using the prior UV map", () => {
  const scene = programmableMilk(
    "[preset00]\nnWaveMode=0\nfWaveAlpha=0\nbMotionVectorsOn=1\nper_frame_1=mv_l=2;",
  );
  // The previous frame is copied with its rows reversed, drawn on, and copied back.
  expect(scene.stages.slice(0, 4).map((s) => [s.read, s.target])).toEqual([
    ["previous", "target:flipped-rows"],
    ["target:motion", "target:flipped-rows"],
    ["target:flipped-rows", "previous"],
    ["previous", "target:warp"],
  ]);
  expect(scene.stages[1]).toMatchObject({ readFrame: "previous", loadIntermediate: true });
  expect(scene.stages.find((s) => s.target === "target:motion")).toMatchObject({
    format: "rg16float",
  });
});

it("copies the rows and draws motion vectors only while projectM draws them", () => {
  const scene = programmableMilk(
    "[preset00]\nnWaveMode=0\nfWaveAlpha=0\nbMotionVectorsOn=1\nper_frame_1=mv_l=2;",
  );
  const start = scene.stages.findIndex((s) => s.target === "target:flipped-rows");
  const counts = (x: number, y: number, alpha: number) => {
    const at = Number(/let k=(\d+)u;/.exec(scene.stages[start + 1]!.code)![1]);
    const data = new Float32Array(at + 9);
    data.set([x, y, 0, 0, 1, 1, 1, 1, alpha], at);
    return scene.stages.slice(start, start + 3).map((s) => s.vertexRange!.count(data, 0));
  };
  expect(counts(12, 9, 1)).toEqual([3, 54, 3]);
  // projectM returns before drawing when either truncated count is zero or alpha is below 0.0001.
  expect(counts(0.9, 9, 1)).toEqual([0, 0, 0]);
  expect(counts(12, 0.9, 1)).toEqual([0, 0, 0]);
  expect(counts(12, 9, 0.00009)).toEqual([0, 0, 0]);
});

it("starts each motion vector where projectM's float32 arithmetic does", () => {
  // projectM computes (i + 0.25) / (count + divert + 0.25 - 1) + offset on the CPU, one float32
  // step at a time. A product with the rounded reciprocal reproduces 34 of these 63 columns and
  // 27 of the 47 rows.
  const measured = JSON.parse(
    readFileSync(
      new URL(
        "../../../verification/classic/inferno-line-plane/motion-starts.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { mv_x: number; mv_y: number; mv_dx: number; mv_dy: number; x: number[]; y: number[] };
  const out = new Float32Array(120);
  motionGrid(
    { x: measured.mv_x, y: measured.mv_y, dx: measured.mv_dx, dy: measured.mv_dy },
    out,
    4,
  );
  // The last column and row fall on 1, where projectM draws nothing.
  expect([...out.subarray(4, 68)]).toEqual([...measured.x.map(Math.fround), -1]);
  expect([...out.subarray(68, 116)]).toEqual([...measured.y.map(Math.fround), -1]);
  expect([...out.subarray(0, 4), ...out.subarray(116)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
});

it("keeps the fractional motion-vector divert until the whole count passes its cap", () => {
  // projectM truncates mv_x and mv_y first and caps the count only above 64 and 48, so a value
  // such as 48.48 keeps 48 rows spread over 48.48 cells. Its MotionVectors.cpp clears the
  // divert only with the cap. Unchained - Free to Feel passes 48.48 at frame 62.
  const rows = (y: number, dy = 0) => {
    const out = new Float32Array(112);
    motionGrid({ x: 12, y, dx: 0, dy }, out, 0);
    return [...out.subarray(64)].filter((value) => value >= 0);
  };
  const columns = (x: number, dx = 0) => {
    const out = new Float32Array(112);
    motionGrid({ x, y: 9, dx, dy: 0 }, out, 0);
    return [...out.subarray(0, 64)].filter((value) => value >= 0);
  };
  // [value, lines drawn, the last line's start]
  const rowCases: [number, number, number][] = [
    [48.48, 48, 47.25 / 47.73],
    [48, 47, 46.25 / 47.25],
    [48.999, 48, 47.25 / 48.249],
    // Above the cap the divert is cleared, and the last row falls on 1 and is not drawn.
    [49, 47, 46.25 / 47.25],
    [62.8, 47, 46.25 / 47.25],
  ];
  for (const [value, count, last] of rowCases) {
    expect(rows(value), `${value} rows`).toHaveLength(count);
    expect(rows(value).at(-1), `${value} rows`).toBeCloseTo(last, 6);
  }
  const columnCases: [number, number, number][] = [
    [64.9, 64, 63.25 / 64.15],
    [65.2, 63, 62.25 / 63.25],
    [11.53, 11, 10.25 / 10.78],
  ];
  for (const [value, count, last] of columnCases) {
    expect(columns(value), `${value} columns`).toHaveLength(count);
    expect(columns(value).at(-1), `${value} columns`).toBeCloseTo(last, 6);
  }
  expect(rows(-3)).toEqual([]);
  expect(columns(0.5)).toEqual([]);
  // mv_dx moves the columns right and mv_dy moves the rows up; a start outside the image is
  // not drawn.
  expect(columns(12, 0.25)[0]).toBeCloseTo(0.25 / 11.25 + 0.25, 6);
  expect(columns(12, 0.25)).toHaveLength(9);
  expect(rows(9, 0.25)[0]).toBeCloseTo(2.25 / 8.25 - 0.25, 6);
  expect(rows(9, 0.25)).toHaveLength(7);
});

it("interpolates each motion vector's own position across projectM's line", () => {
  // The reference GPU's driver draws a smooth line as one line two pixels wide, and the GPU
  // interpolates the line's window position across it as it does across the triangle on the
  // line's first end. Coverage is one less the pixel's distance from that position along x and
  // along y. The position at each end is the clip coordinate scaled and moved in one rounding.
  const stage = motionStage(0);
  expect(stage).toMatchObject({ target: "target:flipped-rows", blend: "over" });
  const code = stage.code;
  for (const part of [
    "@location(0) @interpolate(linear) line:vec2f",
    "fma(select(b,a,first),half,half)",
    "let d=abs(v.pos.xy-v.line);",
    "v.color.a*max(0.,1.-d.x-d.y)",
  ])
    expect(code).toContain(part);
  // The analytic rule stays with shape outlines.
  expect(code).not.toContain("smoothLineCoverage");
  expect(outlineStage(0, 6, false).code).toContain("smoothLineCoverage(");
});

it("covers each motion vector with copies of the triangle on its first end", () => {
  // That triangle moved across the line keeps its interpolation, and no other triangle has it.
  // So each vector is 18 triangles: the triangle two pixels across, which draws nothing and
  // keeps the copies inside the line; 16 copies an eighth of a pixel apart; and the other half
  // of the quad for the pixels by the second end that no copy reaches. The depth test gives
  // each pixel to the first of a vector's triangles to cover it.
  const stage = motionStage(0);
  expect(stage).toMatchObject({ vertices: 54, instances: 64 * 48, depthTest: "greater" });
  expect(stage.vertexRange!.count(Float32Array.of(1, 1, 0, 0, 0, 0, 0, 0, 1), 0)).toBe(54);
  expect(stage.vertexRange!.count(Float32Array.of(1, 1, 0, 0, 0, 0, 0, 0, 0), 0)).toBe(0);
  const code = stage.code;
  for (const part of [
    "let triangle=id/3u;let guard=triangle==0u;let rest=triangle==17u;",
    "let firstEnd=array<vec2f,3>(vec2f(0,-1),vec2f(1,-1),vec2f(0,1));",
    "let secondEnd=array<vec2f,3>(vec2f(1,-1),vec2f(1,1),vec2f(0,1));",
    "let across=select(f32(triangle-1u)*0.125,2.,guard);",
    "let at=floor(select(rb,ra,first)*256.+.5)/256.+minor*(corner.y+select(across,0.,rest));",
    // One depth for every vertex of a vector, a whole step of a 16-bit depth apart.
    "let depth=f32(grid+1u)*16./65535.;",
    "vec4f(color.rgb,select(color.a,0.,guard))",
  ])
    expect(code).toContain(part);
});

it.each([
  ["shape-outline", outlineStage(0, 6, false)],
  ["thick shape-outline", outlineStage(0, 6, false, true)],
])("covers %s pixels as projectM's smooth lines do on the reference GPU", (_, stage) => {
  // Coverage of 1-pixel smooth lines measured from the pinned OpenGL implementation. The line's
  // major-axis endpoints snap to a 1/256-pixel grid: the minor offset is measured from the
  // snapped line, the snap's shift at the pixel is lost from coverage, and the span is
  // half-open on the major axis.
  type Line = {
    start: [number, number];
    end: [number, number];
    pixels: [number, number, number][];
  };
  const measured = JSON.parse(
    readFileSync(
      new URL(
        "../../../verification/classic/girlie-motion-snap/line-coverage.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { sets: Record<string, Line[]> };
  const coverage = emittedLineCoverage(stage.code!);
  for (const [set, lines] of Object.entries(measured.sets))
    for (const [index, line] of lines.entries())
      for (const [x, y, native] of line.pixels) {
        const drawn = coverage(...line.start, ...line.end, x + 0.5, y + 0.5);
        // A pixel centred on a snapped endpoint is lit at the lower end only.
        if (native === 0) expect(drawn, `${set} ${index} (${x}, ${y})`).toBe(0);
        else expect(Math.abs(drawn - native), `${set} ${index} (${x}, ${y})`).toBeLessThan(1e-4);
      }
});

it.each([["shape-outline", outlineStage(0, 6, false)]])(
  "leaves %s pixels outside projectM's snapped line quad dark",
  (_, stage) => {
    // projectM's smooth line produces fragments only inside a quad a pixel either side of the line
    // on the minor axis, with the quad's corners on the 1/256-pixel grid. ORB - Inferno's motion
    // vectors at frame 79 left 16 pixels dark where the line's coverage is not zero. Fifteen lie
    // outside the quad; the sixteenth lies inside, where the rule's coverage is 6.4e-6.
    type Line = {
      start: [number, number];
      end: [number, number];
      pixels: [number, number, number][];
    };
    const { lines } = JSON.parse(
      readFileSync(
        new URL("../../../verification/classic/inferno-line-quad/quad-edges.json", import.meta.url),
        "utf8",
      ),
    ) as { lines: Line[] };
    const coverage = emittedLineCoverage(stage.code!);
    let dark = 0;
    let outside = 0;
    for (const [index, line] of lines.entries())
      for (const [x, y, native] of line.pixels) {
        const drawn = coverage(...line.start, ...line.end, x + 0.5, y + 0.5);
        if (native === 0) {
          dark++;
          if (drawn === 0) outside++;
          expect(drawn, `${index} (${x}, ${y})`).toBeLessThan(1e-5);
        } else expect(Math.abs(drawn - native), `${index} (${x}, ${y})`).toBeLessThan(2e-4);
      }
    expect([dark, outside]).toEqual([16, 15]);
  },
);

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
  expect(stages[0]?.imageUrl).toMatch(/\/textures\/cells\.png$/);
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
    "previous",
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

it("keeps the current warp as the blur source for historical replay", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\ncomp_1=\x60shader_body {ret=GetBlur1(uv);}",
    undefined,
    undefined,
    "projectm-4.1.3",
  );
  expect(scene.stages.find((s) => s.target === "target:horizontal1")?.read).toBe("current");
});

it("draws every blur pass as projectM's quad of two triangles", () => {
  // projectM draws each blur pass as a strip over (0,0)..(1,1), and the GPU interpolates the
  // texture coordinate across its two triangles. The first level's vertical pass darkens toward
  // the edges by 1 - max(x, y) of that coordinate, where one float32 step decides a rounding
  // tie. An oversized triangle interpolates a different last bit at most columns.
  const { stages } = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwarp_1=`shader_body {ret=GetBlur3(uv)+GetBlur1(uv);}",
  );
  const passes = stages.filter((s) => s.dimensions);
  expect(passes).toHaveLength(6);
  for (const pass of passes) {
    expect(pass.vertices).toBe(6);
    expect(pass.topology ?? "triangle-list").toBe("triangle-list");
    // The strip's triangles, (0,1,2) and (2,1,3), with (0,0) at the top left.
    expect(pass.code).toContain("let k=array<u32,6>(0u,1u,2u,2u,1u,3u)[id];");
    expect(pass.code).toContain("let uv=vec2f(f32(k&1u),f32(k>>1u));");
    expect(pass.code).toContain("V(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv,uv)");
  }
  // The warp and composite keep the oversized triangle.
  expect(stages[0]?.code).not.toContain("array<u32,6>(0u,1u,2u,2u,1u,3u)");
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
      // Without a composite shader, the classic display's twelve corner shades follow the lanes.
      const lanes = comp ? storage : storage.subarray(0, -12);
      if (warp) digest.update(lanes.subarray(-8, -4));
      if (version !== 0) digest.update(lanes.subarray(-4));
    }
    expect(digest.digest("hex")).toBe(hash);
  },
);

it("keeps the source order of a scalar accumulated by compound sums", () => {
  // shifter - liquid circuitry sums eight neighbours with `conway += …` and subtracts the centre
  // with `conway -= …`. Metal moved the subtraction to the front of the chain, and an empty cell
  // at frame 22 stayed dark where projectM's sum, in source order, left 2^-25 above zero.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  const body = lower(
    "float c=GetPixel(uv).y;c+=GetBlur1(uv).y;c+=GetBlur2(uv).y;c-=GetPixel(uv).x;ret=c;",
  );
  expect(body).toContain("m_c += sampleBlur1 ( m_uv ) . y;");
  expect(body).toContain("m_c = roundedScalar(m_c) + (sampleBlur2 ( m_uv ) . y);");
  expect(body).toContain("m_c = roundedScalar(m_c) - (sampleMain ( m_uv ) . x);");
  // The chain restarts when the local is assigned, and a branch or a vector is left as written.
  for (const kept of [
    "float c=GetPixel(uv).y;c+=uv.x;c=uv.y;c-=uv.x;ret=c;",
    "float c=GetPixel(uv).y;c+=uv.x;if(uv.x>0.5){c-=uv.y;}ret=c;",
    "float2 c=uv;c+=uv;c-=GetPixel(uv).xy;ret=c.xxy;",
    // A chain of products, as in ORB - Acid Lamp's noise octaves.
    "float c=uv.x;c+=0.5*(GetPixel(uv).x*2-1);c+=0.25*(GetPixel(uv*2).x*2-1);ret=c;",
  ])
    expect(lower(kept), kept).not.toContain("roundedScalar(m_c)");
});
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

it("gives shaders projectM's float32 roaming cosines and sines, computed on the CPU each frame", () => {
  // projectM computes roam_cos, roam_sin, slow_roam_cos and slow_roam_sin on the CPU as
  // 0.5f + 0.5f*cosf(time*k + p) and uploads them. Measured in martin - mucus cervix: bits
  // 2^-10 to 2^-25 of roam_cos.y at capture frames 3, 15, 48 and 57, where the GPU's own cosine
  // of the same angle differed in its last bits.
  const scene = (expression: string) =>
    programmableMilk(
      "[preset00]\nwarp_1=`shader_body {ret=" + expression + ";}\ncomp_1=`shader_body {ret=0.;}",
    );
  const offset = scene("0.").input.storageFloats;
  const { input, stages } = scene("roam_cos.xyz+roam_sin.xyz+slow_roam_cos.xyz+slow_roam_sin.xyz");
  expect(input.storageFloats).toBe(offset + 16);
  const warp = stages.find((stage) => stage.target === "target:warp" && stage.read === "previous")!;
  expect(warp.code).toContain(
    `var m_roam_cos=vec4f(data[${offset}],data[${offset + 1}],data[${offset + 2}],data[${offset + 3}]);`,
  );
  expect(warp.code).toContain(`var m_slow_roam_sin=vec4f(data[${offset + 12}],`);
  expect(warp.code).not.toMatch(/\bcos\(m_time/);
  const storage = new Float32Array(input.storageFloats);
  const bitsOf = (value: number) => [
    Math.floor(((value * 512) % 1) * 256),
    Math.floor(((value * 131072) % 1) * 256),
  ];
  for (const [frame, bits] of [
    [3, [2, 120]],
    [15, [156, 156]],
    [48, [188, 174]],
    [57, [118, 180]],
  ] as const) {
    input.fill(frame - 1, 640, 400, new Float32Array(4), storage);
    expect(bitsOf(storage[offset + 1]!), "frame " + frame).toEqual(bits);
  }
  // Every lane follows MilkDrop's frequencies and phases.
  input.fill(29, 640, 400, new Float32Array(4), storage);
  const time = Math.fround(31 / 60);
  const rates = [
    [0.329, 1.293, 5.07, 20.051, 1.2, 3.9, 2.5, 5.4],
    [0.005, 0.0085, 0.0133, 0.0217, 2.7, 5.3, 4.5, 3.8],
  ];
  for (const [group, rate] of rates.entries())
    for (let lane = 0; lane < 4; lane++) {
      const angle = time * rate[lane]! + rate[lane + 4]!;
      expect(storage[offset + 8 * group + lane]).toBeCloseTo(0.5 + 0.5 * Math.cos(angle), 6);
      expect(storage[offset + 8 * group + 4 + lane]).toBeCloseTo(0.5 + 0.5 * Math.sin(angle), 6);
    }
  // A shader that reads none of them gets no slots.
  expect(scene("_qa.xyz").input.storageFloats).toBe(offset);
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

it.each([
  {
    width: 640,
    height: 400,
    // The sum under sqrtf is fused, so these radii are one step from the unfused sum's.
    radii: [
      [28, 0, "0.7652583122253418"],
      [29, 0, "0.8696240186691284"],
    ],
    // macOS atan2f misses the nearest float32 angle at these grid points.
    angles: [
      [4, 5, "3.3933253288269043"],
      [18, 8, "5.27528715133667"],
    ],
  },
  {
    width: 401,
    height: 641,
    radii: [[4, 3, "0.38742536306381226"]],
    angles: [[7, 6, "3.9217519760131836"]],
  },
] as const)(
  "gives composite shaders projectM's float32 grid radius and angle at $width × $height",
  ({ width, height, radii, angles }) => {
    // projectM computes each composite vertex's rad and ang on the CPU in float32, with macOS
    // atan2f; the GPU's length and atan2 of its own grid positions differ in the last bits.
    const scene = (expression: string) =>
      programmableMilk(
        "[preset00]\nwarp_1=`shader_body {ret=0.;}\ncomp_1=`shader_body {ret=" + expression + ";}",
      );
    const offset = scene("0.").input.storageFloats;
    const { input, stages } = scene("float3(rad,ang,0)");
    expect(input.storageFloats).toBe(offset + 2 * 31 * 23);
    const comp = stages.find((stage) => stage.target === "target:composite")!;
    expect(comp.code).toContain(`data[${offset}u+point]`);
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, width, height, new Float32Array(4), storage);
    for (const [x, y, radius] of radii) expect(String(storage[offset + y * 31 + x])).toBe(radius);
    for (const [x, y, angle] of angles)
      expect(String(storage[offset + 31 * 23 + y * 31 + x])).toBe(angle);
  },
);

it("reloads native warp radii on resize and fills a fresh destination on a repeated frame size", () => {
  const scene = (expression: string) =>
    programmableMilk("[preset00]\nwarp_1=`shader_body {ret=" + expression + ";}");
  const offset = scene("0.").input.storageFloats;
  const { input } = scene("rad");
  // Each vertex's radius, then each vertex's angle.
  expect(input.storageFloats).toBe(offset + 2 * 33 * 25);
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

it.each([
  {
    width: 640,
    height: 400,
    vertices: [
      [0, 0, "-2.582993268966675"],
      [29, 20, "0.4738512933254242"],
      [30, 3, "-0.4918091893196106"],
      [5, 23, "2.44685435295105"],
      [16, 12, "0"],
      // The negative x axis takes macOS libm's float32 pi, one step below the nearest.
      [3, 12, "3.141592502593994"],
      [31, 12, "0"],
      // libm's rational approximation misses the nearest float32 at 52 of these vertices.
      [22, 1, "-0.9912323951721191"],
      [2, 4, "-2.6971733570098877"],
    ],
  },
  {
    width: 401,
    height: 641,
    vertices: [
      [28, 1, "-1.0977199077606201"],
      [0, 2, "-2.2147467136383057"],
    ],
  },
  { width: 640, height: 401, vertices: [[5, 1, "-2.4456262588500977"]] },
] as const)(
  "gives warp shaders projectM's float32 mesh angle at $width × $height",
  ({ width, height, vertices }) => {
    // projectM passes each vertex's atan2f to the warp shader, and the GPU's atan2 differs from it
    // in the last bits.
    const scene = (expression: string) =>
      programmableMilk("[preset00]\nwarp_1=`shader_body {ret=" + expression + ";}");
    const offset = scene("0.").input.storageFloats + 33 * 25;
    const { input, stages } = scene("float3(ang,0,0)");
    const warp = stages.find((stage) => stage.target === "target:warp")!;
    expect(warp.code).not.toContain("atan2");
    expect(warp.code).toContain(`data[${offset}u+index.x+33u*index.y]`);
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, width, height, new Float32Array(4), storage);
    for (const [column, row, angle] of vertices)
      expect(storage[offset + row * 33 + column], `vertex ${column}, ${row}`).toBe(Number(angle));
  },
);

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

it("holds preset values as float32 before equations widen them", () => {
  const f32 = Math.fround;
  // projectM reads each value into a float and widens it into the EEL register. The sum then
  // rounds to another float32 than the sum from the decimal value does.
  const zoomed = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwarp=0\nzoom=1.3345\nper_frame_1=zoom=zoom+0.15;",
  );
  const mesh = new Float32Array(zoomed.input.storageFloats);
  zoomed.input.fill(0, 640, 400, new Float32Array(4), mesh);
  expect(mesh[warpVertexStart]).toBe(f32(f32(1.3345) + 0.15));
  expect(mesh[warpVertexStart]).not.toBe(f32(1.3345 + 0.15));
  // Every float field reaches the equations as its float32, including shape and wave fields.
  const { input } = programmableMilk(
    [
      "[preset00]",
      "fDecay=0.97",
      "rot=0.013",
      "wave_r=0.61",
      "mv_l=0.87",
      "ob_size=0.015",
      "per_frame_1=q1=(decay-0.97)*1000000000;q2=(rot-0.013)*1000000000;q3=(wave_r-0.61)*1000000000;",
      "per_frame_2=q4=(mv_l-0.87)*1000000000;q5=(ob_size-0.015)*1000000000;",
    ].join("\n"),
  );
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  expect(Array.from(storage.subarray(0, 5))).toEqual(
    [0.97, 0.013, 0.61, 0.87, 0.015].map((value) => f32((f32(value) - value) * 1e9)),
  );
  const parsed = legacyPreset("[preset00]\nshapecode_0_rad=0.64926\nwavecode_1_scaling=1.37");
  expect(parsed.properties("shapecode_0_").rad).toBe(f32(0.64926));
  expect(parsed.properties("wavecode_1_").scaling).toBe(f32(1.37));
  // projectM's defaults are float literals too.
  const defaults = programmableMilk(
    "[preset00]\nper_frame_1=q1=(decay-0.98)*1000000000;q2=(wave_a-0.8)*1000000000;q3=(mv_l-0.9)*1000000000;q4=(ob_size-0.01)*1000000000;q5=(ib_size-0.01)*1000000000;",
  );
  const defaulted = new Float32Array(defaults.input.storageFloats);
  defaults.input.fill(0, 640, 400, new Float32Array(4), defaulted);
  expect(Array.from(defaulted.subarray(0, 5))).toEqual(
    [0.98, 0.8, 0.9, 0.01, 0.01].map((value) => f32((f32(value) - value) * 1e9)),
  );
  // The default radius is 0.1f, about 1.49e-9 above 0.1. A floating multiplier
  // gives eight sides. 4.1.8 reads the integer spelling as -294967296 instead.
  const vertexCount = (factor: string, profile: "authentic" | "projectm-4.1.3") => {
    const shape = programmableMilk(
      "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshape_0_per_frame1=sides=3+(rad-0.1)*" +
        factor +
        ";",
      undefined,
      undefined,
      profile,
    );
    const vertices = new Float32Array(shape.input.storageFloats);
    shape.input.fill(0, 640, 400, new Float32Array(shape.input.uniformFloats ?? 16), vertices);
    const fill = shape.stages.find(
      (stage) => stage.vertexRange && !stage.code.includes(reversedRows),
    )!;
    return fill.vertexRange!.count(vertices, 0);
  };
  expect(vertexCount("4000000000.0", "authentic")).toBe(24);
  expect(vertexCount("4000000000", "authentic")).toBe(9);
  expect(vertexCount("4000000000", "projectm-4.1.3")).toBe(24);
});

it("uses projectM 4.1.3 mesh row positions before running per-pixel equations", () => {
  const { input } = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwarp=0\nzoom=1\nper_pixel_1=dx=0.25*above(y,0.47395833);",
    undefined,
    undefined,
    "projectm-4.1.3",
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
      [1, 1, 36.666664123535156, -36.66666793823242, -60],
      [5, 17, 23.333335876464844, -23.333335876464844, 4],
      [19, 25, -23.333335876464844, 23.333335876464844, 36],
    ],
  },
  {
    width: 401,
    height: 641,
    translations: [
      [1, 1, 58.66667175292969, -58.66666793823242, -37.53510284423828],
      [5, 17, 37.333335876464844, -37.333335876464844, 2.5023422241210938],
      [19, 25, -37.333335876464844, 37.333335876464844, 22.52105712890625],
    ],
  },
] as const)(
  "widens float32 viewport coordinates at $width × $height",
  ({ width, height, translations }) => {
    for (const profile of [undefined, "projectm-4.1.3"] as const) {
      const { input } = programmableMilk(
        "[preset00]\nper_pixel_1=dx=(y-.5)*128;dy=(x-.5)*128;",
        undefined,
        undefined,
        profile,
      );
      const storage = new Float32Array(input.storageFloats);
      input.fill(0, width, height, new Float32Array(4), storage);
      // The two versions round y before EEL subtracts 0.5. Row 1 has asymmetric rounding.
      for (const [row, column, dx413, dx418, dy] of translations) {
        const offset = warpVertexStart + (row * 33 + column) * warpVertexStride;
        expect([storage[offset + 10], storage[offset + 11]]).toEqual([
          profile === "projectm-4.1.3" ? dx413 : dx418,
          dy,
        ]);
      }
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
  const fill = scene.stages.find(
    (stage) => stage.vertexRange && !stage.code.includes(reversedRows),
  )!.vertexRange!;
  for (const tick of [0, 1, 2]) {
    scene.input.fill(tick, 640, 400, uniforms, buffers);
    expect([0, 1, 2].map((i) => fill.count(buffers, i))).toEqual([300, 9, 15]);
  }
});

it("nests custom blur limits per level and propagates a collapsed range to deeper levels", () => {
  const preset =
    "[preset00]\nfWaveAlpha=0\nb1n=.125\nb1x=.875\nb2n=.25\nb2x=1\nb3n=.5\nb3x=.75\ncomp_1=`shader_body {ret=GetBlur1(uv)+GetBlur2(uv)+GetBlur3(uv);}";
  const comp = compositeStage(programmableMilk(preset).stages).code;
  for (const [scale, minimum] of [
    [0.75, 0.125],
    [0.625, 0.25],
    [0.25, 0.5],
  ]) {
    expect(comp).toContain(".rgb*" + scale + ";");
    expect(comp).toContain("+" + minimum + ",vec3f(" + minimum + "),");
  }
  const collapsed = compositeStage(
    programmableMilk(preset.replace("b2x=1", "b2x=.25")).stages,
  ).code;
  expect(collapsed).toContain("*0+" + Math.fround(0.2));
  expect(collapsed).toContain("*0+" + Math.fround(Math.fround(0.35) - Math.fround(0.05)));
});

it("rounds a blur sample's product with its range before adding the minimum", () => {
  // projectM's GetBlur1 is `tex2D(sampler_blur1,uv).xyz*_c5.x + _c5.y`, and on the reference GPU
  // its product is rounded before the minimum is added. Left as one expression, Metal fuses the
  // two here. Observing the product's bits keeps them apart.
  const code = (limits: string) =>
    compositeStage(
      programmableMilk(
        "[preset00]\nfWaveAlpha=0\n" + limits + "\ncomp_1=`shader_body {ret=GetBlur1(uv);}",
      ).stages,
    ).code;
  const sample = "textureSampleLevel(blurImage1,blurSampler,uv,0.)";
  const minimum = Math.fround(0.05),
    scale = Math.fround(1 - minimum);
  expect(code("b1n=.05\nb1x=1")).toContain(
    `fn sampleBlur1(uv:vec2f)->vec3f{let product=${sample}.rgb*${scale};` +
      "return clamp(select(product,vec3f(0.),bitcast<vec3u>(product)==vec3u(0x80000000u))" +
      `+${minimum},vec3f(${minimum}),vec3f(1));}`,
  );
  // A range from zero has only the product, and the whole range has neither.
  expect(code("b1n=0\nb1x=.5")).toContain(
    `fn sampleBlur1(uv:vec2f)->vec3f{return clamp(${sample}.rgb*0.5+0,vec3f(0),vec3f(0.5));}`,
  );
  expect(code("b1n=0\nb1x=1")).toContain(`fn sampleBlur1(uv:vec2f)->vec3f{return ${sample}.rgb;}`);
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

it("evaluates init equations with projectM's clock and frame inputs at load", () => {
  // projectM runs the init equations when it loads the preset, between frames: the reference
  // clock then reads one frame before the first rendered frame's 2/60, and nothing has played.
  const source =
    "[preset00]\nper_frame_init_1=q1=time;q2=frame;q3=fps;q4=meshx;q5=meshy;q6=bass_att+mid+treb_att;";
  const read = (scene: ReturnType<typeof programmableMilk>) => {
    const storage = new Float32Array(scene.input.storageFloats);
    scene.input.fill(0, 640, 400, new Float32Array(scene.input.uniformFloats ?? 16), storage);
    return [...storage.slice(0, 6)];
  };
  expect(read(programmableMilk(source))).toEqual([Math.fround(1 / 60), 0, 60, 32, 24, 0]);
  // A track's clock starts with the track, so its init sees time zero.
  const track = programmableMilk(source, () => () => 0);
  expect(read(track)[0]).toBe(0);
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

it("4.1.3 replay matches the pinned EEL scanner for single ampersand", () => {
  const source = readFileSync(
    new URL("../../../verification/fixtures/eel-ampersand.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(source, undefined, undefined, "projectm-4.1.3");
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

it.each([
  [false, 129, 0, [0, 1, 64, 128]],
  [false, 512, 120, [0, 0, 240, 479]],
  [false, 700, -5, [0, 0, 240, 479]],
  [true, 173, 61, [0, 2, 224, 448]],
  [true, 4, 999, [0, 127, 254, 381]],
] as const)(
  "selects native custom wave inputs for spectrum=%s samples=%i sep=%i",
  (spectrum, samples, sep, expected) => {
    const preset = legacyPreset(`[preset00]
fWaveAlpha=0
fWaveScale=1
wavecode_0_enabled=1
wavecode_0_samples=${samples}
wavecode_0_sep=${sep}
wavecode_0_bSpectrum=${Number(spectrum)}
wave_0_per_point1=x=.5+.5*value1;y=.5+.5*value2;`);
    const geometry = legacyGeometry(preset, "authentic");
    const signal = createAnalysis().update(new Float32Array(1600), 0);
    const left = spectrum ? signal.spectrumLeft : signal.left;
    const right = spectrum ? signal.spectrumRight : signal.right;
    for (let i = 0; i < left.length; i++) {
      left[i] = i;
      right[i] = -i;
    }
    const data = new Float32Array(geometry.floats);
    geometry.reset({});
    geometry.draw({}, signal, 640, 640, data, false);
    const count = Math.min(samples, 512);
    expect(geometry.stages[1]?.vertices).toBe(2 * count - 1);
    const wave = data.subarray(borderStart + borderNames.length);
    const scale = Math.fround(spectrum ? 0.15 : 0.004);
    for (const [j, i] of [0, 1, Math.floor(count / 2), count - 1].entries()) {
      expect(wave[6 * i]).toBeCloseTo(expected[j]! * scale, 5);
      expect(wave[6 * i + 1]).toBeCloseTo(-expected[j]! * scale, 5);
    }
  },
);

it("bounds custom wave samples per frame and skips undersized draws", () => {
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwavecode_0_enabled=1\nwave_0_per_frame1=samples=if(above(frame,2),999,frame);",
  );
  const data = new Float32Array(scene.input.storageFloats);
  const stage = scene.stages.find((s) => s.topology === "line-strip")!;
  const counts = [1, 2, 3].map((tick) => {
    scene.input.fill(tick, 640, 400, new Float32Array(4), data);
    return stage.vertexRange?.count(data, 0);
  });
  expect(counts).toEqual([0, 3, 1023]);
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

it("4.1.3 replay takes max, min and sign of a NaN as projectM's evaluator does", () => {
  // Measured through a composite readout of projectM 4.1.3: max and min return the other operand
  // in either order, and sign returns -1 whichever sign the NaN carries. Eo.S.+Phat Speak with the
  // orb takes `zm = max(abs(zm),.99)*sign(zm)` of `log(sqrt(2)-rd)` where rd passes sqrt(2).
  const state = {};
  compileEquations(
    "n=sqrt(-1);a=max(n,.75);b=max(.75,n);c=min(n,.25);d=min(.25,n);e=sign(n);f=sign(-n);g=sign(log(-1));zm=max(abs(log(-1)),.99)*sign(log(-1));h=max(n,n);",
    undefined,
    "projectm-4.1.3",
  )(state);
  expect(state).toMatchObject({
    a: 0.75,
    b: 0.75,
    c: 0.25,
    d: 0.25,
    e: -1,
    f: -1,
    g: -1,
    zm: -0.99,
    h: NaN,
  });
  // Ordered operands are unchanged.
  compileEquations(
    "i=max(-2,3);j=min(-2,3);k=sign(0);l=sign(-0.5);m=sign(4);",
    undefined,
    "projectm-4.1.3",
  )(state);
  expect(state).toMatchObject({ i: 3, j: -2, k: 0, l: -1, m: 1 });
});

it("4.1.3 replay carries a NaN through every equation block, as projectM's evaluator does", () => {
  // projectm-eval stores a domain error in its register and reads it in later statements.
  const state = { zero: 0 };
  compileEquations(
    "x=sqrt(-1);lt=below(x,0);gt=below(0,x);y=x*zero;",
    undefined,
    "projectm-4.1.3",
  )(state);
  expect(state).toMatchObject({ x: NaN, lt: 1, gt: 1, y: NaN });
  // yin - 300 - Daydreamer's wave 3 takes its alpha from the square root of a negative number
  // where a sample is below q3. projectM's colour modulo keeps the NaN and the GPU lights those
  // points, which a zeroed alpha hid; drawn alone, the wave matched projectM only with the NaN.
  const scene = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nwavecode_0_enabled=1\nwavecode_0_samples=8\nwave_0_per_point1=a=sqrt(sample-.5);",
    undefined,
    undefined,
    "projectm-4.1.3",
  );
  const storage = new Float32Array(scene.input.storageFloats);
  scene.input.fill(0, 640, 400, new Float32Array(4), storage);
  const wave = storage.subarray(borderStart + borderNames.length);
  expect(wave[6 * 0 + 5]).toBeNaN();
  expect(wave[6 * 7 + 5]).toBeCloseTo(Math.SQRT1_2, 6);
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

it("computes the classic wave's alpha and colour in float32 steps, as projectM does", () => {
  const f = Math.fround;
  const silence = createAnalysis().update(new Float32Array(1600), 0);
  let volume = silence.volume;
  const drawn = (values: Record<string, number>, frame: Record<string, number>) => {
    const out = new Float32Array(481 * 6);
    classicWave(values, () => 0).draw(
      { wave_x: 0.5, wave_y: 0.5, wave_r: 1, wave_g: 1, wave_b: 1, wave_brighten: 0, ...frame },
      { ...silence, volume },
      640,
      400,
      out,
    );
    return [...out.subarray(2, 6)];
  };
  // Each expected value is the float32 chain; one rounding of the float64 result gives its
  // neighbour. The volume fades the alpha in three float32 operations.
  const fade = { bmodwavealphabyvolume: 1, fmodwavealphastart: f(0.97), fmodwavealphaend: f(1.67) };
  volume = 1.0051993131637573;
  expect(drawn(fade, { wave_a: f(1.2) })[3]).toBe(0.060341641306877136);
  // projectM's volume fade replaces the mode's own scale instead of adding to it.
  expect(drawn({ ...fade, nwavemode: 5 }, { wave_a: f(1.2) })[3]).toBe(0.060341641306877136);
  volume = 0.5;
  expect(drawn(fade, { wave_a: f(1.2) })[3]).toBe(0);
  volume = 2;
  expect(drawn(fade, { wave_a: f(0.6) })[3]).toBe(f(0.6));
  // Modes 2 and 5 scale by a float32 constant for the image size.
  expect(drawn({ nwavemode: 5 }, { wave_a: 0.4716981053352356 })[3]).toBe(0.05188678950071335);
  // Mode 3 multiplies by its constant, by 1.3 and by the squared treble, one at a time.
  expect(
    drawn({ nwavemode: 3 }, { wave_a: 0.01886792480945587, treb: 1.1103092432022095 })[3],
  ).toBe(0.006652395240962505);
  // The colour is rounded to float32 before it is divided by its largest channel.
  const colour = { wave_r: 0.8031002743642928, wave_g: 0.7409297426825682, wave_b: 0.25 };
  expect(drawn({}, { ...colour, wave_a: 1, wave_brighten: 1 }).slice(0, 3)).toEqual([
    1,
    0.9225867986679077,
    f(f(0.25) / f(0.8031002743642928)),
  ]);
  expect(drawn({}, { ...colour, wave_a: 1 }).slice(0, 3)).toEqual([
    f(0.8031002743642928),
    f(0.7409297426825682),
    0.25,
  ]);
});

it("places the 4.1.8 spiral and clipped line at native float32 vertices", () => {
  const signal = createAnalysis().update(new Float32Array(1600), 0);
  signal.right[0] = 0.412;
  signal.left[32] = -0.318;
  signal.left[257] = -0.318;
  const point = (mode: number, index: number, wave_x: number, wave_mystery: number) => {
    const wave = classicWave({ nwavemode: mode, fwavescale: 128, fwavesmoothing: 0 }, () => 0);
    const out = new Float32Array(241 * 6);
    wave.draw(
      { wave_x, wave_y: 0.5, time: 0.75, wave_mystery, wave_a: 1, wave_r: 1, wave_g: 1, wave_b: 1 },
      signal,
      640,
      400,
      out,
    );
    return Array.from(out.subarray(index * 6, index * 6 + 2));
  };
  expect(point(1, 0, 0.5, -0.28)).toEqual([0.090304210782051086, -0.40198162198066711]);
  expect(point(6, 57, 0.9, 0)).toEqual([0.46743667125701904, -0.72049975395202637]);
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

it("keeps in-range wave_mystery at float32 precision and wraps values outside the range", () => {
  // At time zero with silent PCM on a square canvas the circle's first x is 0.5 + mystery.
  const silence = createAnalysis().update(new Float32Array(1600), 0);
  const out = new Float32Array(241 * 6);
  for (const profile of [undefined, "projectm-4.1.3"] as const) {
    const wave = classicWave({ nwavemode: 0 }, () => 0, profile);
    for (const [mystery, x] of [
      [0.2, profile === "projectm-4.1.3" ? 0.7000000476837158 : 0.699999988079071],
      [-1, -0.5],
      [1, 1.5],
      [-1.25, 1.25],
      [1.25, -0.25],
    ] as const) {
      wave.draw(
        {
          time: 0,
          wave_x: 0.5,
          wave_y: 0.5,
          wave_mystery: mystery,
          wave_a: 1,
          wave_r: 1,
          wave_g: 1,
          wave_b: 1,
          wave_brighten: 0,
        },
        silence,
        400,
        400,
        out,
      );
      expect(out[0], String(mystery)).toBe(x);
    }
  }
});

it("places classic circle vertices where projectM 4.1.3 float32 arithmetic does", () => {
  // projectM's own inputs and vertices, dumped from Circle::GenerateVertices as float32 values.
  const { cases } = JSON.parse(
    readFileSync(
      new URL(
        "../../../verification/classic/ouboros-classic-circle/circle-vertices.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as {
    cases: {
      preset: string;
      frame: number;
      values: Record<string, number>;
      registers: Record<string, number>;
      raw: number[];
      vertices: [number, number][];
    }[];
  };
  expect(cases.map((c) => c.frame)).toEqual([1, 94, 100, 48, 38]);
  for (const c of cases) {
    const wave = classicWave(
      { nwavemode: 0, bwavedots: 1, ...c.values },
      () => 0,
      "projectm-4.1.3",
    );
    const signal = createAnalysis().update(new Float32Array(1600), 0);
    signal.right.set(c.raw);
    const out = new Float32Array(241 * 6);
    // The frame's time is a float64 that projectM rounds to the dumped float32.
    const time = (c.frame + 1) / 60;
    expect(Math.fround(time)).toBe(c.registers.time);
    wave.draw(
      { ...c.registers, time, wave_a: 1, wave_r: 1, wave_g: 1, wave_b: 1, wave_brighten: 0 },
      signal,
      640,
      400,
      out,
    );
    const drawn = c.vertices.map((_, i) => [out[6 * i], -out[6 * i + 1]!]);
    expect(drawn, `${c.preset} frame ${c.frame}`).toEqual(c.vertices);
  }
});

it("places derivative line vertices where projectM 4.1.3 float32 arithmetic does", () => {
  // projectM's own vertices for three frames of Machine Code (Relief Block Mix), dumped as
  // float32 values. Float64 arithmetic put half of the coordinates on a neighbouring float32.
  // At frame 39 that moved one vertex across a 1/256-pixel snap, and a lit pixel with it.
  const { values, registers, cases } = JSON.parse(
    readFileSync(
      new URL(
        "../../../verification/classic/derivative-line-rows/derivative-vertices.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as {
    values: Record<string, number>;
    registers: Record<string, number>;
    cases: { frame: number; vertices: [number, number][] }[];
  };
  expect(cases.map((c) => c.frame)).toEqual([1, 39, 70]);
  const wave = classicWave(values, () => 0, "projectm-4.1.3");
  const analysis = createAnalysis();
  const pcm = new Float32Array(1600);
  const out = new Float32Array(161 * 6);
  let tick = 0;
  for (const c of cases) {
    // The reference harness's audio up to the frame, which the line's samples come from.
    for (; tick < c.frame - 1; tick++) {
      fillFixture(tick, pcm);
      analysis.update(pcm, tick);
    }
    fillFixture(tick, pcm);
    const signal = analysis.update(pcm, tick++);
    wave.draw(
      { ...registers, time: (c.frame + 1) / 60, wave_a: 1, wave_r: 1, wave_g: 1, wave_b: 1 },
      signal,
      640,
      400,
      out,
    );
    const drawn = c.vertices.map((_, i) => [out[6 * i], -out[6 * i + 1]!]);
    expect(drawn, `frame ${c.frame}`).toEqual(c.vertices);
  }
});

it("4.1.3 replay carries native NaN translations through intermediate per-pixel assignments", () => {
  const source = readFileSync(
    new URL("../../../verification/fixtures/warp-nan.milk", import.meta.url),
    "utf8",
  );
  const { input } = programmableMilk(source, undefined, undefined, "projectm-4.1.3");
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
    for (const profile of [undefined, "projectm-4.1.3"] as const) {
      for (const [column, row, radius, angle] of vertices) {
        const expectedAngle = profile === "projectm-4.1.3" ? angle : -Number(angle);
        const { input } = programmableMilk(
          `[preset00]\nper_pixel_1=dx=rad-(${radius});dy=ang-(${expectedAngle});`,
          undefined,
          undefined,
          profile,
        );
        const storage = new Float32Array(input.storageFloats);
        input.fill(0, width, height, new Float32Array(4), storage);
        const at = warpVertexStart + (row * 33 + column) * warpVertexStride;
        // Negating the centre angle in 4.1.8 leaves negative zero after subtraction.
        expect([storage[at + 10], storage[at + 11]], `vertex ${column}, ${row}`).toEqual([
          0,
          Object.is(expectedAngle, -0) ? -0 : 0,
        ]);
      }
    }
  },
);

it("divides by the stretch in the warp vertex shader, as projectM does", () => {
  // projectM's warp vertex shader computes (u - cx)/sx. A reciprocal rounded on the CPU and then
  // multiplied left Eo.S.+Phat Speak with the orb's warp coordinates a unit in the last place away
  // at whole mesh cells.
  const { input, stages } = programmableMilk("[preset00]\nper_pixel_1=sx=3;sy=0.7;");
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  const at = warpVertexStart + (5 * 33 + 7) * warpVertexStride;
  expect([storage[at + 4], storage[at + 5]]).toEqual([3, Math.fround(0.7)]);
  const warp = stages
    .map((stage) => (stage as { code?: string }).code ?? "")
    .find((code) => code.includes("let stretch="));
  expect(warp).toContain("aspect,.5-center)/stretch;");
});

it("4.1.3 replay uses native unordered below and above results in equation clamps", () => {
  const state = {};
  compileEquations(
    "t=pow(-1,0.5);left=below(t,1);right=below(1,t);both=below(t,t);same=below(1,1);high=above(t,1);rev=above(1,t);clamp=if(below(t,0.01),0.01,t);",
    undefined,
    "projectm-4.1.3",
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

it("rounds the first scalar rotation contribution before adding the second", () => {
  const source =
    "shader_body {float2 p=uv;float2 v=GetPixel(uv).xy;p.x+=v.x*q1+v.y*q2;p.y+=v.x*q2-v.y*q1;ret=GetPixel(p);}";
  const body = translateShader(source, "warp").body;
  expect(body).toContain("m_p.x = roundedScalar(m_p.x + roundedTerm1(m_v . x * m_q1)) +");
  expect(body).toContain("m_p.y = roundedScalar(m_p.y + roundedTerm1(m_v . x * m_q2)) -");
  expect(translateShader(source, "warp", "projectm-4.1.3").body).toContain("m_p.x +=");
});

it("preserves the RGB lane split before a scalar subtraction and fuses the subsequent blur gain", () => {
  const source =
    "shader_body {float3 c=GetPixel(uv);float3 n=GetPixel(uv_orig);c=pow(c,1)+.06*n-length(uv)*.03;float3 b=GetBlur1(uv);ret=-b*.1+c;}";
  const body = translateShader(source, "warp").body;
  expect(body).toContain("fma(vec3f(.06),m_n,(m_c)).z");
  expect(body).toContain("m_ret = vec3f(fma(- m_b,vec3f(.1),m_c))");
  expect(translateShader(source, "warp", "projectm-4.1.3").body).not.toContain("fma(vec3f(.06)");
});

it("keeps the base sign only for literal shader powers of one in Authentic", () => {
  const source = "shader_body {float v=-.5;ret=float3(pow(v,1),pow(v,1.0),pow(v,q1));}";
  expect(translateShader(source).body.match(/pow\(abs\(/g)).toHaveLength(1);
  expect(translateShader(source, "comp", "projectm-4.1.3").body.match(/pow\(abs\(/g)).toHaveLength(
    3,
  );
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

it("places textured shape corners and texture coordinates where projectM does", () => {
  // projectM 4.1.3 computes each corner on the CPU in float32, with the __sincosf that clang
  // folds its sinf and cosf into. The golden file holds the bits of its vertices for this
  // shape at 640 x 400: the centre, then each corner's x, y, u and v.
  const { stages, input } = programmableMilk(
    "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_sides=100\nshapecode_0_textured=1\n" +
      "shapecode_0_x=0.43\nshapecode_0_y=0.56\nshapecode_0_rad=0.789\nshapecode_0_ang=0.367\n" +
      "shapecode_0_tex_ang=0.11\nshapecode_0_tex_zoom=1.17257\nshapecode_0_a=1\nshapecode_0_a2=1",
  );
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  const bits = new Uint32Array(storage.buffer);
  const code = stages.find((stage) => stage.code.includes("shapeSampler:sampler"))!.code;
  const fill = Number(/let k=(\d+)u\+id\*6u/.exec(code)![1]);
  const [centre, ...corners] = shapeCorners.vertices;
  const negated = (value: number) => (value ^ 0x80000000) >>> 0;
  const positions = (k: number) => [bits[k], bits[k + 1]];
  for (let t = 0; t < shapeCorners.sides; t++) {
    const k = fill + t * 18;
    const next = corners[(t + 1) % shapeCorners.sides]!;
    expect(positions(k), `centre of triangle ${t}`).toEqual([centre![0], negated(centre![1]!)]);
    expect(positions(k + 6), `corner ${t}`).toEqual([corners[t]![0], negated(corners[t]![1]!)]);
    expect(positions(k + 12), `corner ${t + 1}`).toEqual([next[0], negated(next[1]!)]);
  }
  const uv = /let c=(\d+)u\+/.exec(code);
  expect(uv, "texture coordinates stored for each corner").not.toBeNull();
  const start = Number(uv![1]);
  for (let j = 0; j < shapeCorners.sides; j++)
    expect(
      [bits[start + 2 * j], bits[start + 2 * j + 1]],
      `corner ${j} texture coordinate`,
    ).toEqual(corners[j]!.slice(2));
});

const reversedRows =
  "textureLoad(mainImage,vec2i(p.x,i32(textureDimensions(mainImage).y)-1-p.y),0)";

it("rasterizes a textured shape in projectM's bottom-up rows", () => {
  // projectM draws shapes into an OpenGL framebuffer whose first row is the bottom of the image.
  // The GPU interpolates a textured shape's texture coordinate from those window positions, and a
  // coordinate a few units in the last place away moves a filter weight to the next 1/256 step.
  // Widmo copies its top-down history into a target with the rows reversed, draws the shape there
  // with y negated, and copies the rows back.
  const { stages } = programmableMilk(
    "[preset00]\nshapecode_0_enabled=1\nshapecode_0_sides=4\nshapecode_0_textured=1\nshapecode_0_a=1",
  );
  const at = stages.findIndex((stage) => stage.code.includes("shapeSampler:sampler"));
  const [into, shape, back] = stages.slice(at - 1, at + 2);
  expect(shape!.target).toMatch(/^target:/);
  expect(shape!.loadIntermediate).toBe(true);
  expect(shape!.read).toBe("previous");
  expect(shape!.code).toContain("vec4f(data[k],-data[k+1u],0,1)");
  expect([into!.read, into!.target]).toEqual(["current", shape!.target]);
  expect([back!.read, back!.target]).toEqual([shape!.target, "history"]);
  for (const copy of [into!, back!]) expect(copy.code).toContain(reversedRows);
});

it.each(["textured=instance;", "textured=0;additive=instance;"])(
  "shares one row round trip across interleaved fills and outlines for %s",
  (perFrame) => {
    const source =
      "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_num_inst=2\nshapecode_0_sides=4\n" +
      "shapecode_0_textured=1\nshapecode_0_border_a=1\nshape_0_per_frame1=" +
      perFrame;
    const { stages, input } = programmableMilk(source);
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, 640, 400, new Float32Array(4), storage);
    const occurrences = new Map<(typeof stages)[number], number>();
    const active = stages.slice(2, -1).flatMap((stage) => {
      const n = occurrences.get(stage) ?? 0;
      occurrences.set(stage, n + 1);
      const count = stage.vertexRange?.count(storage, n) ?? stage.vertices;
      return count ? [[stage.read, stage.target, count, stage.blend]] : [];
    });
    const rows = "target:flipped-rows";
    const blend = perFrame.includes("additive") ? "add" : "over";
    expect(active).toEqual([
      ["current", rows, 3, undefined],
      ["none", rows, 12, "over"],
      ["none", rows, 24, "over"],
      [blend === "add" ? "none" : "previous", rows, 12, blend],
      ["none", rows, 24, blend],
      [rows, "history", 3, undefined],
    ]);
  },
);

it("4.1.3 replay copies rows around an interleaved shape's fills only when one of them draws", () => {
  const copies = (perFrame: string) => {
    const { stages, input } = programmableMilk(
      "[preset00]\nfWaveAlpha=0\nshapecode_0_enabled=1\nshapecode_0_num_inst=2\nshapecode_0_sides=4\n" +
        "shapecode_0_textured=1\nshapecode_0_border_a=1\nshape_0_per_frame1=" +
        perFrame,
      undefined,
      undefined,
      "projectm-4.1.3",
    );
    const storage = new Float32Array(input.storageFloats);
    input.fill(0, 640, 400, new Float32Array(4), storage);
    return stages
      .filter(
        (stage) =>
          stage.code.includes(reversedRows) &&
          [stage.read, stage.target].includes("target:flipped-rows"),
      )
      .map((copy) => copy.vertexRange?.count(storage, 0));
  };
  // Each instance draws one of its two fills, which share one run of flipped rows, so the rows
  // are copied in and back for both. Gating the copy back on the textured fill alone lost the
  // first instance's untextured fill.
  expect(copies("textured=instance;")).toEqual([3, 3, 3, 3]);
  // An additive and an opaque fill are separated by the outline, so each run copies only for
  // the instance that draws it.
  expect(copies("textured=0;additive=instance;")).toEqual([3, 3, 0, 0, 0, 0, 3, 3]);
});

it("draws each overlapping shape's outline before the next fill with fixed side counts", () => {
  const { stages, input } = programmableMilk(
    "[preset00]\nshapecode_0_enabled=1\nshapecode_0_num_inst=2\nshapecode_0_sides=4\n" +
      "shapecode_0_border_a=1\nwarp_1=`shader_body {ret=0.;}\ncomp_1=`shader_body {ret=GetPixel(uv);}",
  );
  const storage = new Float32Array(input.storageFloats);
  input.fill(0, 640, 400, new Float32Array(4), storage);
  const ranges = stages.filter((stage) => stage.vertexRange && !stage.code.includes(reversedRows));
  expect(ranges.map((stage, i) => stage.vertexRange!.count(storage, Math.floor(i / 2)))).toEqual([
    12, 24, 12, 24,
  ]);
  expect(ranges[0]).toBe(ranges[2]);
  expect(ranges[1]).toBe(ranges[3]);
});

it("4.1.3 replay carries signed infinity through frame registers into the following color equation", () => {
  const state = { zero: 0, ob_b: 0, ib_b: 0 };
  compileEquations(
    "ob_b=-1.81535745*log10(zero)+.6;ib_b=1-ob_b;",
    undefined,
    "projectm-4.1.3",
  )(state);
  expect(state.ob_b).toBe(Infinity);
  expect(state.ib_b).toBe(-Infinity);
});

it("draws consecutive custom lines, thin or thick, in one run on projectM's rows", () => {
  const waves = [1, 1, 0, 1].map((thick, i) =>
    [`wavecode_${i}_enabled=1`, `wavecode_${i}_bDrawThick=${thick}`].join("\n"),
  );
  const scene = programmableMilk(["[preset00]", "fWaveAlpha=0", ...waves].join("\n"));
  const target = "target:flipped-rows";
  expect(scene.stages.slice(2, -1).map((s) => [s.read, s.target, !!s.loadIntermediate])).toEqual([
    ["current", target, false],
    ["none", target, true],
    ["none", target, true],
    ["none", target, true],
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

it("rounds a stored product before a varying sum reads it, as projectM's mult0 does", () => {
  // projectM's translation wraps each product in mult0, whose zero test keeps the product
  // rounded when a later sum reads it through a local. Metal would otherwise fuse the two.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  const stored = "float2 bl=.034*GetPixel(uv).xy;";
  expect(lower(stored + "ret=tex2D(sampler_main,uv-bl);")).toContain(
    "sampleMain ( m_uv - roundedTerm2(m_bl) )",
  );
  // A constant term fuses in both, and a later assignment replaces the product.
  expect(lower(stored + "ret=tex2D(sampler_main,bl+.5);")).not.toContain("roundedTerm");
  expect(lower(stored + "bl=uv;ret=tex2D(sampler_main,uv-bl);")).not.toContain("roundedTerm");
});

it("fuses the third lane of a sum of two vector products, as projectM's compiler does", () => {
  // projectM's compiler evaluates a three-lane sum in two lanes and one. The first two keep both
  // products rounded; the third fuses the second product into the first, as measured in
  // martin - lightning [Goody tunnel artifact tweak]'s `ret1 = -blur*.1+ crisp*1.1`.
  const lower = (body: string) =>
    translateShader(
      "shader_body {float3 b=GetBlur1(uv);float3 c=GetPixel(uv);" + body + "}",
      "warp",
    ).body;
  expect(lower("ret=-b*.1+c*1.1;")).toContain(
    "vec3f((roundedTerm3(- m_b * .1) + roundedTerm3(m_c * 1.1)).xy, fma(m_c,vec3f(1.1),roundedTerm3(- m_b * .1)).z)",
  );
  // A longer sum, as in Geiss - Blur Mix 3, a difference and a two-lane sum keep every lane rounded.
  for (const kept of ["ret=c*1+b*3+GetBlur2(uv)*0;", "ret=c*1.1-b*.1;", "ret.xy=c.xy*1.1+b.xy*.1;"])
    expect(lower(kept)).not.toContain("fma(");
});

it("fuses the third lane of a literal product added to a plain term, as projectM's compiler does", () => {
  // With no zero test between them, the third lane fuses the product into the term and the first
  // two keep it rounded, as measured in martin - Geiss - Psychotic Roulette's warp.
  const lower = (body: string) =>
    translateShader(
      "shader_body {float3 n=GetBlur2(uv)+1;float3 b=GetBlur1(uv);" + body + "}",
      "warp",
    ).body;
  expect(lower("float3 c=tex2D(sampler_main,uv)+n*0.1;ret=c;")).toContain(
    "vec3f((sampleMain ( m_uv ) + roundedTerm3(m_n * 0.1)).xy, fma(m_n,vec3f(0.1),sampleMain ( m_uv )).z)",
  );
  expect(lower("float3 c=GetPixel(uv);ret=-.4*b+c;")).toContain(
    "vec3f((roundedTerm3(- .4 * m_b) + m_c).xy, fma(vec3f(- .4),m_b,m_c).z)",
  );
  // A difference, a scalar, a longer sum and a literal term keep every lane rounded.
  for (const kept of [
    "ret=GetPixel(uv)-n*0.1;",
    "ret.x=GetPixel(uv).x+n.x*0.1;",
    "ret=GetPixel(uv)+n*0.1+b;",
    "ret=n*0.1+0.2;",
  ])
    expect(lower(kept)).not.toContain(".z)");
});

it("subtracts a literal from a sampled term before a product, as projectM's compiler does", () => {
  // Hexcollie, Flexi, ORB, Eo.S. n DaNOnE - Pineal Massage's warp computes
  // `tex2D(sampler_fc_main,uv_bg).z - (tex2D(sampler_fc_main,uv_bg).z - GetBlur3(uv_bg).z)*0.02 - 0.008`.
  // Readouts of its inputs and result fit projectM's (t - 0.008) - round((t - b)*0.02) at all
  // 190,899 pixels whose inputs match.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  const t = "sampleFC ( m_uv ) . z";
  const product = "roundedTerm1(( sampleFC ( m_uv ) . z - sampleBlur3 ( m_uv ) . z ) * 0.02)";
  const body = lower(
    "ret.z = tex2D(sampler_fc_main,uv).z - (tex2D(sampler_fc_main,uv).z - GetBlur3(uv).z)*0.02 - 0.008;",
  );
  expect(body).toContain("roundedScalar(" + t + " - 0.008) - " + product);
  expect(body).not.toContain(product + " - 0.008");
  // A literal ahead of the sampled term, or a term that is itself a sum, keeps the sum as written.
  expect(
    lower(
      "ret.z = 0.1 + tex2D(sampler_fc_main,uv).z - (tex2D(sampler_fc_main,uv).z - GetBlur3(uv).z)*0.02 - 0.008;",
    ),
  ).not.toContain("roundedScalar(" + t + " - 0.008)");
});

it("adds a literal to the next term before a varying product, as projectM's compiler does", () => {
  // projectM's compiler evaluates `c + x*y + t` as round(x*y) + round(c + t): mult0 keeps the
  // product rounded and the literal joins the next term first, also when `c + x*y` is held in a
  // variable, as in cope - the drain to heaven's `ruv = 0.5 + (uv-0.5)*(1+rc.y*0.03)` and
  // `ruv.y + pow(rc.x, 0.005)`.
  const lower = (body: string) =>
    translateShader("shader_body {float3 c=GetPixel(uv);" + body + "ret=c;}", "warp").body;
  const sum = "roundedTerm1(0.5 + pow(abs(m_c . x),0.005))";
  expect(lower("float y = 0.5 + (uv.y-0.5)*(1+(c.y*0.03)) + pow(c.x,0.005);")).toContain(
    "roundedTerm1(( m_uv . y - 0.5 ) * ( 1 + ( m_c . y * 0.03 ) )) + " + sum,
  );
  const held = lower("float2 r = 0.5 + (uv-0.5)*(1+(c.y*0.03)); float y = r.y + pow(c.x,0.005);");
  expect(held).toContain(") . y) + " + sum);
  expect(held).not.toContain("fma(");
  expect(held).not.toContain("m_r . y + pow");
  // Reassigning a factor's input, or adding a literal, keeps the sum as written.
  expect(
    lower("float2 r = 0.5 + (uv-0.5)*(1+(c.y*0.03)); uv = uv*2; float y = r.y + pow(c.x,0.005);"),
  ).toContain("m_r . y + pow");
  // A literal term makes the literals a constant, which the product fuses with, as in drain's
  // `ruv.x + pow(rc.x,0)`: the compiler folds pow(x, 0) to 1.
  expect(lower("float y = 0.5 + (uv.y-0.5)*(1+(c.y*0.03)) + 1;")).toContain(
    "fma(( m_uv . y - 0.5 ),( 1 + ( m_c . y * 0.03 ) ),(0.5 + 1))",
  );
  expect(lower("float2 r = 0.5 + (uv-0.5)*(1+(c.y*0.03)); float y = r.x + pow(c.x,0);")).toContain(
    ") . x,(0.5 + 1.0))",
  );
  expect(lower("float y = pow(c.x,0) + pow(c,0).y;")).toContain("1.0 + vec3f(1.0) . y");
  expect(lower("float2 y = 0.5 + (uv-0.5)*(1+(c.y*0.03)) + 1;")).toContain(",vec2f(0.5 + 1)))");
  // A product with a literal factor keeps its sum as written, as in Flexi - Milkcore's
  // `0.5 + p*aspect.zw*3.3 + float2(q25,q26)`.
  expect(lower("float y = 0.5 + (uv.y-0.5)*3.3 + pow(c.x,0.005);")).not.toContain(sum);
  expect(
    lower("float2 r = uv; r = 0.5 + (r-0.5)*(1+(c.y*0.03)); float y = r.y + pow(c.x,0.005);"),
  ).toContain("m_r . y + pow");
});

it("rounds a varying product before a q or an expression of uniforms scales it again", () => {
  // projectM passes q1..q32 as uniforms, so mult0 keeps `float2(h1,h2)*texsize.zw` rounded before
  // `(8+6*q11)` scales it, as in martin - mucus cervix. Metal could otherwise reorder the product.
  const lower = (body: string) =>
    translateShader("shader_body {float2 v=sin(uv*7);" + body + "ret=GetPixel(uv);}", "warp").body;
  expect(lower("uv-=v*texsize.zw*(8+6*q11);")).toContain(
    "roundedTerm2(m_v * m_texsize . zw) * ( 8 + 6 * m_q11 )",
  );
  expect(lower("uv-=v*texsize.zw*(q1*q2);")).toContain(
    "roundedTerm2(m_v * m_texsize . zw) * ( m_q1 * m_q2 )",
  );
  expect(lower("uv-=v*texsize.zw*q11;")).toContain("roundedTerm2(m_v * m_texsize . zw) * m_q11");
  expect(lower("uv-=v*roam_cos.xy*q11;")).toContain("roundedTerm2(m_v * m_roam_cos . xy) * m_q11");
  // A q the shader assigns, directly or through a compound assignment, is a variable.
  for (const assigned of ["q11=uv.x;", "q11+=uv.x;"])
    expect(lower(assigned + "uv-=v*texsize.zw*(8+6*q11);")).toContain(
      "roundedProduct2(m_v * m_texsize . zw * ( 8 + 6 * m__qc.z ))",
    );
});

it("rounds a stored product before a constant scales it, alone or in a vector constructor", () => {
  // mult0 keeps `h1 = cos(…)*sin(…)` rounded before `float2(h1,h2)*texsize.zw` scales it, as
  // measured in martin - mucus cervix at frame 7. Metal regrouped the stored product with the
  // uniform and left uv.x one unit in the last place away at 1,290 pixels.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  const stored = "float h1=cos(uv.y*q1)*sin(-uv.y);float h2=sin(uv.x)*cos(uv.y*q2);";
  expect(lower(stored + "uv-=float2(h1,h2)*texsize.zw*(8+6*q11);ret=GetPixel(uv);")).toContain(
    "roundedTerm2(roundedTerm2(vec2f ( m_h1 , m_h2 )) * m_texsize . zw) * ( 8 + 6 * m_q11 )",
  );
  expect(lower(stored + "ret.x=h1*q1;")).toContain("roundedTerm1(m_h1) * m_q1");
  // Locals that hold no product, and stored products scaled by a varying value, are left alone.
  expect(lower("float h=sin(uv.y);ret.x=h*q1;")).not.toContain("roundedTerm");
  expect(lower("float a=sin(uv.y);float b=cos(uv.x);ret.xy=float2(a,b)*texsize.zw;")).not.toContain(
    "roundedTerm",
  );
  expect(lower(stored + "ret.x=h1*uv.x;")).not.toContain("roundedTerm1(m_h1)");
});

it("fuses a product without a literal factor into a sampled scalar, even when a factor is a sum", () => {
  // martin - mucus cervix, measured at frame 15: projectM fuses `dx += f1*(noise.x - .5)` into
  // one multiply-add. Widmo rounded the product, leaving zz one unit in the last place away.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  const noise =
    "float dx=lum(GetPixel(uv+.01)-GetPixel(uv-.01));float f1=.15+.1*q28;float2 uv4=uv+time/100;";
  expect(lower(noise + "dx+=f1*(tex2D(sampler_noise_hq,uv4).x-.5);ret.x=dx;")).toContain(
    "m_dx = fma(m_f1, ( sampleNoise ( m_uv4 ) . x - .5 ), m_dx);",
  );
  expect(lower(noise + "dx-=(tex2D(sampler_noise_hq,uv4).x-.5)*f1;ret.x=dx;")).toContain(
    "m_dx = fma(-(( sampleNoise ( m_uv4 ) . x - .5 )), m_f1, m_dx);",
  );
  // With a literal factor the product stays rounded, as before, and a variable holding no sampled
  // value keeps it rounded too.
  expect(lower("float3 r=GetPixel(uv);r.z+=(r.z-GetBlur1(uv).z)*0.1;ret=r;")).not.toMatch(
    /= fma\(/,
  );
  expect(lower("float dx=GetPixel(uv).x;dx+=(GetBlur1(uv).x-.5)*q1*.04;ret.x=dx;")).not.toMatch(
    /= fma\(/,
  );
  expect(lower("float dx=uv.x;dx+=q1*(GetBlur1(uv).x-.5);ret.x=dx;")).not.toMatch(/= fma\(/);
});

it("holds a stored constant sum before a literal scales it", () => {
  // martin - mucus cervix stores `color = .9+.1*roam_cos` and adds `.05*color`. projectM keeps
  // color rounded; Metal folded the literal into the sum, as .045 + .005*roam_cos, and the term
  // differed from projectM's at every pixel at frame 1.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  expect(lower("float3 color=.9+.1*roam_cos;ret=GetPixel(uv)+.05*color;")).toContain(
    ".05 * roundedRgb(m_color)",
  );
  expect(lower("float c=q1*.5-.25;ret.x=c*3;")).toContain("roundedScalar(m_c) * 3");
  // A sum without a literal term, a varying sum and a varying scale are left as written.
  for (const kept of [
    "float c=q1+q2;ret.x=c*3;",
    "float c=uv.x+.5;ret.x=c*3;",
    "float c=q1+.5;ret.x=c*uv.y;",
  ])
    expect(lower(kept), kept).not.toContain("roundedScalar(m_c)");
});

it("rounds a varying product before a constant scales it again, as projectM's mult0 does", () => {
  // mult0 keeps each product rounded in order. Metal would otherwise multiply the uniform and the
  // literal first, as in Flexi - infused with the spiral's `float2(dy.z,-dx.z)*texsize.zw*60`.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  expect(lower("float2 o=uv.yx*texsize.zw*60;ret=tex2D(sampler_main,uv+o);")).toContain(
    "roundedTerm2(m_uv . yx * m_texsize . zw) * 60",
  );
  expect(lower("ret.x=60*(uv.x*q1);")).toContain("60 * roundedTerm1(( m_uv . x * m_q1 ))");
  // A product of varying factors, or of constants alone, is left to the compiler.
  expect(lower("ret.x=uv.x*uv.y*GetPixel(uv).x;")).not.toContain("roundedTerm");
  expect(lower("ret.x=uv.x*(q1*2);")).not.toContain("roundedTerm");
});

it("fuses a product without a literal factor into a texture sample, as projectM's compiler does", () => {
  // mult0 keeps such a product behind a zero test, and the compiler fuses a sampled term into it.
  // Measured in Flexi - infused with the spiral's `GetPixel(uv_dz).z + (…)*200*length(uv_dz-uv)`.
  const lower = (body: string) => translateShader("shader_body {" + body + "}", "warp").body;
  expect(lower("ret.x=GetPixel(uv).x+uv.x*q1;")).toContain(
    "m_ret.x = fma(m_uv . x,m_q1,sampleMain ( m_uv ) . x);",
  );
  expect(lower("ret.x=GetPixel(uv).x-uv.x*uv.y;")).toContain(
    "m_ret.x = fma(-(m_uv . x),m_uv . y,sampleMain ( m_uv ) . x);",
  );
  expect(lower("ret=uv.x*GetBlur1(uv)+GetPixel(uv);")).toContain(
    "fma(vec3f(m_uv . x),sampleBlur1 ( m_uv ),sampleMain ( m_uv ))",
  );
  // A literal factor, or a term that is not a sample, keeps the product rounded.
  expect(lower("ret.x=GetPixel(uv).x+uv.x*2;")).toContain("roundedTerm1(m_uv . x * 2)");
  expect(lower("ret.x=uv.y+uv.x*GetPixel(uv).x;")).toContain(
    "roundedTerm1(m_uv . x * sampleMain ( m_uv ) . x)",
  ); // A literal vector is a literal factor, and a sum containing samples is not a sample.
  expect(lower("ret=GetPixel(uv)+GetPixel(uv).z*float3(-0.6,1,2);")).not.toContain("fma(");
  expect(lower("ret.x=uv.x*q1+(GetPixel(uv).x+GetBlur1(uv).x);")).not.toContain("fma(");
});

it("holds a product rounded in a texture coordinate where Metal would fuse it", () => {
  // projectM computes martin - lightning's `tex2D(sampler_main, uv-zz*.02)` coordinate as
  // `uv - round(zz*.02)`. Metal contracted the sum through roundedTerm at a few hundred pixels,
  // and fma(x, y, 0) rounds the product where Metal cannot fold it back.
  const lower = (body: string) =>
    translateShader("shader_body {float2 zz=GetPixel(uv).xy;" + body + "}", "warp").body;
  expect(lower("ret=tex2D(sampler_main,uv-zz*.02);")).toContain(
    "sampleMain ( m_uv - fma(m_zz,vec2f(.02),vec2f(0.)) )",
  );
  expect(lower("ret=tex2D(sampler_main,uv+zz*zz.y);")).toContain(
    "m_uv + fma(m_zz,vec2f(m_zz . y),vec2f(0.))",
  );
  // A product divided by a literal is held too, as in martin - Geiss - Psychotic Roulette's
  // `corr*uv/2+q23`, where projectM rounds corr*uv before the sum. A quotient that ends the
  // coordinate is left as written.
  expect(lower("float k=q1;ret=tex2D(sampler_main,k*uv/2+q23);")).toContain(
    "sampleMain ( fma(vec2f(m_k),m_uv,vec2f(0.)) / 2 + m_q23 )",
  );
  expect(lower("float k=q1;ret=tex2D(sampler_main,k*uv/2);")).toContain("m_k * m_uv / 2");
  // Outside a coordinate the product keeps roundedTerm, as the corpus measured.
  expect(lower("float2 c=uv-zz*.02;ret=tex2D(sampler_main,c);")).toContain(
    "m_uv - roundedTerm2(m_zz * .02)",
  );
});

it("regroups a constant less two sampled terms as projectM does", () => {
  const lower = (statement: string) =>
    translateShader("shader_body {ret.z=GetPixel(uv).z*0.95;" + statement + "}", "warp").body;
  const sampled = "GetBlur3(uv-floor(uv)).x-tex2D(sampler_main,uv).y*0.05";
  expect(lower("ret.z+=0.03-" + sampled + ";")).toContain(
    "m_ret.z = roundedScalar(m_ret.z + 0.03) - roundedScalar(sampleBlur3 ( m_uv - floor ( m_uv ) ) . x + roundedTerm1(sampleMain ( m_uv ) . y * 0.05));",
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

it("treats a vector of literals as a literal in a sum, as projectM's compiler does", () => {
  // Flexi - working with infinity's warp takes a Julia step, `float2(u*u - v*v, 2*u*v) + c` with
  // `float2 c = float2(0.4,0.74)`, copies it to `uv_d`, and samples the blur at `uv_d +
  // float2(0,1)*d`. Readouts at frame 10 fit projectM's round(fma(2u, v, c)) + d at all 27,824
  // pixels compared; Metal had folded c + d into the fused step.
  const lower = (statements: string) =>
    translateShader("shader_body {" + statements + "ret=GetPixel(uv);}", "warp").body;
  const julia = "float2 j=(uv_orig-0.5)*1.75;j=float2(j.x*j.x-j.y*j.y,2*j.x*j.y)+";
  const sample = "float2 d=texsize.zw*8;float2 k=j;float3 b=GetBlur1(k+float2(0,1)*d);";
  for (const c of ["c;", "float2(0.4,0.74);"]) {
    const body = lower("float2 c=float2(0.4,0.74);" + julia + c + sample);
    // Only the product lane is rounded; projectM folds d.x into the plain lane's c.x.
    expect(body).toContain("sampleBlur1 ( vec2f((m_k).x,roundedScalar((m_k).y)) + ");
    // A term that varies is added to the whole rounded sum, as before.
    expect(lower("float2 c=float2(0.4,0.74);" + julia + c + "float2 k=j+uv;")).toContain(
      "roundedUvOffset(m_j) + m_uv",
    );
  }
  // A vector with a term that is not a literal keeps the sum as written.
  expect(lower("float2 c=float2(0.4,uv.x);" + julia + "c;" + sample)).toContain(
    "sampleBlur1 ( m_k + ",
  );
  // Without a product lane, a constant term is folded into the literal.
  expect(lower("float2 j=float2(uv.x-uv.y,uv.y)+float2(0.4,0.74);" + sample)).toContain(
    "sampleBlur1 ( m_k + ",
  );
});

it("folds a literal after a term into the literal a product was rounded with", () => {
  const lower = (statements: string) =>
    translateShader("shader_body {" + statements + "}", "warp").body;
  // ORB - Inferno's warp. projectM computes round(fma(uv - 0.5, k, 0.5 - 0.01)) plus the blur
  // term, at all 256,000 pixels of frame 79. Metal added the 0.01 to the blur term instead.
  expect(
    lower(
      "ret = tex2D( sampler_main, ((uv-0.5)*(0.97 + rad*0.02)) + 0.5 + GetBlur1((uv - 0.5)*0.9 + 0.5)*0.1 - 0.01).xyz;",
    ),
  ).toContain(
    "sampleMain ( roundedUvOffset(( ( m_uv - 0.5 ) * ( 0.97 + m_rad * 0.02 ) ) + 0.49000000953674316) + roundedTerm2((sampleBlur1 ( ( m_uv - 0.5 ) * 0.9 + 0.5 ) * 0.1).xy) )",
  );
  // The fold is in float32: 0.5f - 0.01f, then rounded. A literal added folds the same way, a
  // first literal subtracted keeps its sign, and a whole sum keeps its decimal point.
  expect(Math.fround(0.5 - Math.fround(0.01))).toBe(0.49000000953674316);
  expect(lower("float2 c=uv*rad+0.5+texsize.zw*q1+0.25;ret=GetPixel(c);")).toContain(
    "roundedUvOffset(m_uv * m_rad + 0.75) + ",
  );
  expect(lower("float2 c=uv*rad-0.5+texsize.zw*q1-0.25;ret=GetPixel(c);")).toContain(
    "roundedUvOffset(m_uv * m_rad + (-0.75)) + ",
  );
  expect(lower("float2 c=uv*rad+0.5-texsize.zw*q1+0.5;ret=GetPixel(c);")).toContain(
    "roundedUvOffset(m_uv * m_rad + 1.0) - ",
  );
  // Without a product before the first literal, or with no literal after the term, nothing folds.
  expect(lower("float2 c=uv+0.5+texsize.zw*q1-0.01;ret=GetPixel(c);")).toContain("- 0.01");
  expect(lower("float2 c=uv*rad+0.5+texsize.zw*q1;ret=GetPixel(c);")).toContain(
    "roundedUvOffset(m_uv * m_rad + 0.5) + ",
  );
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

it("rounds a literal fused with a literal-scaled product before a term is added to it", () => {
  // In Flexi + bdrv - what to do [Phat edit], `uv_y = 0.5 + (lerp(uv_orig,uv,0.02)-0.5)*0.99` is
  // fma(e, 0.99, 0.5) rounded in projectM, and `uv_y + float2(1,0)*d` adds to that float. Metal
  // can otherwise fold the 0.5 into the term, as fma(e, 0.99, 0.5 + d.x).
  const lower = (statements: string) =>
    translateShader("shader_body {" + statements + "ret=GetPixel(uv);}", "warp").body;
  const held = lower(
    "float2 y=0.5+(lerp(uv_orig,uv,0.02)-0.5)*0.99;float2 d=texsize.zw*12;" +
      "float2 a=y+float2(1,0)*d;float2 b=y-float2(0,1)*d;float2 m=y+a*texsize.zw*48;",
  );
  expect(held).toContain(
    "var m_y:vec2f = vec2f(0.5 + ( mix ( m_uv_orig , m_uv , 0.02 ) - 0.5 ) * 0.99);",
  );
  expect(held).toContain("var m_a:vec2f = vec2f(roundedUvOffset(m_y) + ");
  expect(held).toContain("var m_b:vec2f = vec2f(roundedUvOffset(m_y) - ");
  expect(held).toContain("var m_m:vec2f = vec2f(roundedUvOffset(m_y) + ");
  expect(lower("float2 a=0.5+(uv-0.5)*0.99+texsize.zw;")).toContain(
    "var m_a:vec2f = vec2f(roundedUvOffset(0.5 + ( m_uv - 0.5 ) * 0.99) + m_texsize . zw);",
  );
  expect(lower("float a=0.5+uv.x*0.99;a+=uv.y;")).toContain(
    "m_a = roundedScalar(m_a) + (m_uv . y);",
  );
  // A literal term folds into the first, a literal without a product has nothing to fuse with, and
  // a product without a literal factor follows the rule for cope - the drain to heaven.
  for (const kept of [
    "float b=0.5+uv.x*0.99+1;",
    "float b=0.5+uv.x*0.99;float c=b+1;",
    "float b=0.5+uv.x+uv.y;",
    "float b=0.5+uv.x*0.99;b=uv.y;float c=b+uv.x;",
    "int i=1+int(uv.x)*2+int(uv.y);",
  ])
    expect(lower(kept), kept).not.toMatch(/rounded(?:Scalar|UvOffset|Rgb|Vec4)\(/);
  expect(lower("float b=0.5+(uv.x-0.5)*uv.y+ret.x;")).not.toMatch(/roundedScalar\(0\.5/);
});

it("fuses the second lane of a two-scalar offset scaled by a literal into a held literal sum", () => {
  // In what to do [Phat edit], `my_uv = uv_y + float2(dx,dy)*texsize.zw*48` is, in projectM,
  // uv_y.x + round(p.x*48) in its first lane and fma(p.y, 48, uv_y.y) in its second, where p is
  // the rounded product of the two scalars with texsize.zw and uv_y holds `0.5 + (…-0.5)*0.99`.
  const lower = (statements: string) =>
    translateShader(
      "shader_body {float dx=GetPixel(uv).x;float dy=GetPixel(uv).y;" +
        statements +
        "ret=GetPixel(uv);}",
      "warp",
    ).body;
  const p = "(roundedTerm2(vec2f ( m_dx , m_dy ) * m_texsize . zw))";
  const y = "(roundedUvOffset(m_y))";
  expect(lower("float2 y=0.5+(uv-0.5)*0.99;float2 m=y+float2(dx,dy)*texsize.zw*48;")).toContain(
    `var m_m:vec2f = vec2f(roundedUvOffset(vec2f(${y}.x + roundedTerm1(${p}.x * 48), fma(${p}.y, 48, ${y}.y))));`,
  );
  // With a plain coordinate on the left projectM rounds both lanes: fusing the second made a copy
  // of the original with `uv_orig +` differ from frame 82, and Flexi - infused with the spiral
  // diverge. A difference, a longer sum, an offset that is not built from two scalars and one
  // without the product in between were not measured, and keep both lanes rounded too.
  for (const kept of [
    "float2 m=uv+float2(dx,dy)*texsize.zw*48;",
    "float2 m=uv_orig+float2(dx,dy)*texsize.zw*48;",
    "float2 y=0.5+(uv-0.5)*0.99;float2 m=y-float2(dx,dy)*texsize.zw*48;",
    "float2 y=0.5+(uv-0.5)*0.99;float2 m=y+float2(dx,dy)*texsize.zw*48+uv_orig;",
    "float2 y=0.5+(uv-0.5)*0.99;float2 v=GetPixel(uv).xy;float2 m=y+v*texsize.zw*48;",
    "float2 y=0.5+(uv-0.5)*0.99;float2 m=y+float2(dx,dy)*48;",
    "float2 y=0.5+(uv-0.5)*0.99;float2 m=y+float2(dx,dy)*texsize.zw*q1;",
  ])
    expect(lower(kept), kept).not.toContain("fma(");
});

it("smooths every wave in projectM's SmoothWave order", () => {
  const ordered = [
    "let pair=fma(vec2f(-.15),prev,1.15*p.pos.xy);",
    "let triple=fma(vec2f(1.15),next,pair);",
    "p.pos=vec4f(.5*fma(vec2f(-.15),after,triple),0,1);",
  ];
  // projectM smooths custom-wave points before it draws them as dots, thin lines or thick lines.
  // Its classic waveforms pass through the same function: the order reproduced all 57,360
  // midpoint coordinates of 120 classic circle frames, and the symmetric form 29,150.
  for (const [topology, wave, instances] of [
    ["point-list", "custom", 1],
    ["line-strip", "custom", 1],
    ["line-strip", "custom", 4],
    ["point-list", "smoothed", 4],
    ["line-strip", "smoothed", 1],
    ["line-strip", "centered-spiro", 1],
    ["line-strip", "derivative-line", 1],
  ] as const) {
    const code = geometryStage(0, 8, topology, true, wave, instances).code;
    for (const line of ordered) expect(code, `${topology} ${wave}`).toContain(line);
    expect(code, `${topology} ${wave}`).not.toContain(".575*");
  }
});

// Runs the emitted WGSL motion-vector coverage as JavaScript. The function uses scalar
// arithmetic only, so the translation is a renaming of its built-ins.
function emittedLineCoverage(
  code: string,
): (ax: number, ay: number, bx: number, by: number, px: number, py: number) => number {
  const body =
    /fn smoothLineCoverage\(ax:f32,ay:f32,bx:f32,by:f32,px:f32,py:f32\)->f32\{\n([^]*?)\n\}/.exec(
      code,
    )?.[1];
  if (body === undefined) throw new Error("The stage has no smooth-line coverage");
  const script = body
    .replaceAll("let ", "const ")
    .replaceAll(/\b(abs|floor|min|max)\(/g, "Math.$1(");
  const select = (no: number, yes: number, when: boolean) => (when ? yes : no);
  // oxlint-disable-next-line no-new-func, no-implied-eval
  const run = new Function("select", "ax", "ay", "bx", "by", "px", "py", script) as (
    ...args: unknown[]
  ) => number;
  return (ax, ay, bx, by, px, py) => run(select, ax, ay, bx, by, px, py);
}

// Runs the emitted WGSL viewport product as JavaScript. Its steps are integer operations that
// mean the same in both languages once the unsigned shifts and bit casts are spelled out.
function emittedViewportProduct(code: string): (a: number, b: number) => number {
  const body = /fn viewportProduct\(a:f32,b:f32\)->f32\{\n([^]*?)\n\}/.exec(code)?.[1];
  if (body === undefined) throw new Error("The stage has no viewport product");
  const script = body
    .replaceAll("let ", "const ")
    .replaceAll(/\b(0x[0-9a-f]+|\d+)u\b/g, "$1")
    .replaceAll(">>", ">>>")
    .replaceAll("bitcast<u32>(", "bits(")
    .replaceAll("bitcast<f32>(", "float(")
    .replaceAll("return a*b;", "return Math.fround(a*b);");
  const words = new Uint32Array(1);
  const floats = new Float32Array(words.buffer);
  const bits = (value: number) => ((floats[0] = value), words[0]!);
  const float = (value: number) => ((words[0] = value), floats[0]!);
  const select = (no: number, yes: number, when: boolean) => (when ? yes : no);
  // oxlint-disable-next-line no-new-func, no-implied-eval
  const run = new Function("bits", "float", "select", "a", "b", script) as (
    ...args: unknown[]
  ) => number;
  return (a, b) => run(bits, float, select, a, b);
}

// The product of two float32 values as a multiplier that adds half an ulp of the smaller
// binade to the exact product and then truncates to the result's own binade.
function unnormalisedRounding(a: number, b: number): number {
  const exponent = (value: number) => Math.floor(Math.log2(Math.abs(value)));
  const mantissa = (value: number) => BigInt(Math.abs(value) / 2 ** (exponent(value) - 23));
  const sum = mantissa(a) * mantissa(b) + (1n << 22n);
  const shift = sum >= 1n << 47n ? 24n : 23n;
  const scale = 2 ** (exponent(a) + exponent(b) - 46 + Number(shift));
  return Math.sign(a) * Math.sign(b) * Number(sum >> shift) * scale;
}

const pointCell = (product: number, half: number) =>
  Math.ceil(Math.floor(Math.fround(product + half) * 256 + 0.5) / 256) - 1;

it("snaps wave dots to projectM's native point cells", () => {
  // Measured against projectM on 434,400 dots placed within a few float32 ulps of 1/256-pixel
  // ties in rows and columns: each window coordinate is the clip coordinate times half the
  // viewport as the GPU's viewport transform rounds it, plus half the viewport, counted from
  // the left and from the bottom. A tie on the 1/256-pixel grid rounds up.
  const snap = [
    "let half=params.xy*.5;",
    "let window=vec2f(viewportProduct(p.pos.x,half.x),viewportProduct(p.pos.y,half.y))+half;",
    "let cell=ceil(floor(window*256.+.5)/256.)-1.;",
    "p.pos=vec4f((cell+.5)/params.xy*2.-1.,0,1);",
  ].join("\n ");
  for (const wave of ["custom", "smoothed"] as const) {
    const code = geometryStage(0, 8, "point-list", true, wave).code;
    expect(code, wave).toContain(snap);
    expect(code, wave).not.toContain("round(pixel*256.)");
  }
  // Lines keep their own tie rules.
  const line = geometryStage(0, 8, "line-strip", true, "custom").code;
  expect(line).not.toContain("viewportProduct");
});

it("scales a dot's clip coordinate as the GPU's viewport transform does", () => {
  const product = emittedViewportProduct(geometryStage(0, 8, "point-list", true, "custom").code);
  // projectM's lit cell for dots whose scaled coordinate rounds differently to nearest:
  // clip coordinate, half the viewport, and the cell from the left or from the bottom.
  for (const [clip, half, cell] of [
    [0.22188104689121246, 320, 390],
    [0.5031310319900513, 320, 481],
    [-0.7343689203262329, 320, 84],
    [0.8468809723854065, 320, 590],
    [0.8100096583366394, 200, 361],
    [-0.11499027907848358, 200, 177],
    [-0.4999902546405792, 200, 100],
    [0.36000967025756836, 200, 271],
  ] as const) {
    expect(pointCell(product(clip, half), half), String(clip)).toBe(cell);
    expect(pointCell(Math.fround(clip * half), half), String(clip)).not.toBe(cell);
  }
  // A product that stays in its binade rounds a tie away from zero; one that carries into
  // the next binade rounds up only from three quarters of an ulp.
  expect(product(1 + 3 * 2 ** -23, 1.5)).toBe(1.5 + 5 * 2 ** -23);
  expect(product(-(1 + 3 * 2 ** -23), 1.5)).toBe(-(1.5 + 5 * 2 ** -23));
  expect(product(1.5 + 2 ** -22, 1.5)).toBe(2.25 + 2 ** -22);
  expect(product(1.5 + 2 ** -23, 1.5)).toBe(2.25 + 2 ** -22);
  expect(product(0, 320)).toBe(0);
  expect(product(0.5, 320)).toBe(160);
  expect(product(2 ** -140, 320)).toBe(Math.fround(2 ** -140 * 320));
  const float32 = fc
    .tuple(fc.integer({ min: 2 ** 23, max: 2 ** 24 - 1 }), fc.integer({ min: -60, max: -18 }))
    .chain(([mantissa, exponent]) =>
      fc.constantFrom(1, -1).map((sign) => sign * mantissa * 2 ** exponent),
    );
  const half = fc.oneof(
    fc.integer({ min: 1, max: 16384 }).map((size) => size / 2),
    fc.integer({ min: 2 ** 23, max: 2 ** 24 - 1 }).map((mantissa) => mantissa * 2 ** -14),
  );
  fc.assert(
    fc.property(float32, half, (clip, size) => {
      expect(product(clip, size)).toBe(unnormalisedRounding(clip, size));
    }),
    { numRuns: 20000 },
  );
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

it("adds a vector less a widened scalar to a compound sum as one term, as projectM does", () => {
  // projectM writes the scalar as vec3(…), and its compiler keeps `crisp + (a - vec3(b))`, as
  // measured in martin - mucus cervix's `crisp +=.05*color - length(zz)*.3`. Metal added `a` first.
  const lower = (body: string) =>
    translateShader(
      "shader_body {float3 c=GetPixel(uv);float3 k=GetBlur1(uv);" + body + "ret=c;}",
      "warp",
    ).body;
  expect(lower("c+=.05*k-length(uv)*.3;")).toContain(
    "m_c = m_c + roundedRgb(roundedTerm3(.05 * m_k) - roundedTerm1(length ( m_uv ) * .3));",
  );
  expect(lower("c-=k*q1-uv.x;")).toContain("m_c = m_c - roundedRgb(");
  // Terms of one width, a literal first term, a sum and a lane keep the compound sum, as measured in
  // martin - deep blue, martin - axon3 and Flexi - mindblob 2.0.
  for (const kept of [
    "c+=.08*k-k*uv.x;",
    "c+=.015-length(uv)*q1;",
    "c+=k*q1+uv.x;",
    "c.x+=k.x*q1-uv.x;",
  ])
    expect(lower(kept)).not.toContain("roundedRgb(");
});

it("rounds a product before adding it to a term that varies", () => {
  const lower = (statements: string) =>
    translateShader(
      "shader_body {float2 g=GetPixel(uv*.37).xy;" + statements + "ret=GetPixel(uv);}",
      "warp",
    ).body;
  // projectM rounds the product first; Metal would otherwise fuse it into the sum. A term's helper
  // also keeps Metal from adding modf's whole part after the other term, which rounds the sum
  // twice, as in the noise dither of Geiss - Explosion 3.
  expect(lower("float2 c=uv+g*texsize.zw;")).toContain(
    "var m_c:vec2f = vec2f(m_uv + roundedTerm2(m_g * m_texsize . zw));",
  );
  expect(lower("float2 c=g*texsize.zw-uv;")).toContain(
    "var m_c:vec2f = vec2f(roundedTerm2(m_g * m_texsize . zw) - m_uv);",
  );
  expect(lower("float2 c=uv*0.9+g*texsize.zw;")).toContain(
    "vec2f(roundedTerm2(m_uv * 0.9) + roundedTerm2(m_g * m_texsize . zw));",
  );
  expect(lower("float2 c=uv*g*texsize.zw+uv;")).toContain(
    "vec2f(roundedTerm2(roundedTerm2(m_uv * m_g) * m_texsize . zw) + m_uv);",
  );
  expect(lower("float s=uv.x*g.x+uv.y;")).toContain(
    "var m_s:f32 = roundedTerm1(m_uv . x * m_g . x) + m_uv . y;",
  );
  expect(lower("float3 t=GetPixel(uv)*0.6+GetBlur1(uv)*0.4;")).toMatch(
    /roundedTerm3\(sampleMain \( m_uv \) \* 0\.6\) \+ roundedTerm3\(sampleBlur1 \( m_uv \) \* 0\.4\)/,
  );
  expect(
    lower("float2 d=uv_orig*texsize.xy*texsize_noise_lq.zw+rand_frame.xy;ret=GetPixel(d);"),
  ).toContain(
    "vec2f(roundedTerm2(roundedTerm2(m_uv_orig * m_texsize . xy) * m_texsize_noise_lq . zw) + m_rand_frame . xy)",
  );
  // A compound sum adds the product to the variable.
  expect(lower("float2 v=uv;v+=g*texsize.zw;")).toContain(
    "m_v += roundedProduct2(m_g * m_texsize . zw);",
  );
  expect(lower("float v=uv.x;v-=g.x*uv.y;")).toContain(
    "m_v -= roundedProduct1(m_g . x * m_uv . y);",
  );
  // projectM fuses the product into a variable that holds a sampled value, as in the blue channel
  // of shifter - liquid circuitry: `ret.z += GetBlur1(uv_orig).z*.45`.
  expect(lower("float z=GetPixel(uv).z*.97-.03;z+=GetBlur1(uv).z*.45;")).toContain(
    "m_z = fma(sampleBlur1 ( m_uv ) . z, .45, m_z);",
  );
  expect(lower("float3 r=GetPixel(uv);r.z+=uv.x*.45;")).toContain(
    "m_r.z = fma(m_uv . x, .45, m_r.z);",
  );
  expect(lower("float z=GetPixel(uv).z;z-=uv.x*.45;")).toContain(
    "m_z = fma(-(m_uv . x), .45, m_z);",
  );
  // A variable that holds no sampled value keeps the product rounded, even a sampled product.
  for (const kept of [
    "float z=uv.y*.97-.03;z+=GetBlur1(uv).z*.45;",
    "float z=GetPixel(uv).z;z=uv.y;z+=uv.x*.45;",
    "float3 r=GetPixel(uv);r.z=uv.y;r.z+=uv.x*.45;",
    "float3 r=GetPixel(uv);r.y=uv.y;r.y+=uv.x*.45;",
    // A vector sum of a sampled product, as in Geiss - Reaction Diffusion 2, and a scalar
    // whose sum factor reads the variable itself are unmeasured.
    "float3 r=GetPixel(uv);r+=GetBlur1(uv)*0.4;",
    "float3 r=GetPixel(uv);r.z+=(r.z-GetBlur1(uv).z)*0.1;",
    // A vector holding no sampled value keeps even a vector sum factor rounded.
    "float3 r=uv.xyx;r+=(GetBlur1(uv)-0.5)*0.04;",
  ])
    expect(lower(kept)).not.toMatch(/= fma\(/);
  // Flexi - predator-prey-spirals, measured at frame 2: projectM rounds the product of
  // `ret += (tex2D(sampler_noise_lq, dither_uv).xyz-0.5)*0.04` in red and green and fuses it
  // into blue, when a later statement reads the colour.
  expect(lower("float3 r=GetPixel(uv);r+=(GetBlur1(uv)-0.5)*0.04;r-=r.yzx*0.1;")).toMatch(
    /let (lhs\d+)=vec3f\(\( sampleBlur1 \( m_uv \) - 0\.5 \)\);let (rhs\d+)=vec3f\(vec3f\(0\.04\)\);\nm_r = vec3f\(m_r\.xy \+ roundedProduct2\(\1\.xy\*\2\.xy\), fma\(\1\.z, \2\.z, m_r\.z\)\);/,
  );
  expect(lower("float3 r=GetPixel(uv);r-=0.04*(GetBlur1(uv)-0.5);ret=r;")).toMatch(
    /let (lhs\d+)=-vec3f\(vec3f\(0\.04\)\);let (rhs\d+)=vec3f\(\( sampleBlur1 \( m_uv \) - 0\.5 \)\);/,
  );
  for (const kept of [
    // As the last write, in Flexi + fiShbRaiN - witchcraft, all three lanes stay rounded.
    "float3 r=GetPixel(uv);ret=r;r+=(GetBlur1(uv)-0.5)*0.04;",
    // A factor reading the colour, as in Geiss - Skin Dots Multi-layer 3, is unmeasured.
    "float3 r=GetPixel(uv);r+=(r-GetBlur2(uv))*0.3;ret=r;",
    // Two- and four-lane sums are unmeasured.
    "float2 r=GetPixel(uv).xy;r+=(GetBlur1(uv).xy-0.5)*0.04;ret.xy=r;",
    "float4 r=float4(GetPixel(uv),1);r+=(float4(GetBlur1(uv),1)-0.5)*0.04;ret=r.xyz;",
  ])
    expect(lower(kept)).not.toMatch(/let lhs\d+=|= fma\(/);
  // The product stays rounded when the compound sum also adds a literal, as in the green channel
  // of Flexi - mindblob 2.0: `ret.y += (ret.y - GetBlur3(my_uv).y)*0.1 + 0.03`.
  expect(lower("float v=uv.x;v+=g.x*uv.y+0.03;")).toContain(
    "m_v += roundedProduct1(m_g . x * m_uv . y) + 0.03;",
  );
  expect(lower("float2 v=uv;v-=g*texsize.zw-0.5;")).toContain(
    "m_v -= roundedProduct2(m_g * m_texsize . zw) - 0.5;",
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
    expect(lower(kept), kept).not.toMatch(/rounded(?:Product|Term)/);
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

it("draws bounded shape groups on the warp before a single history copy", () => {
  const scene = programmableMilk(
    [
      "[preset00]",
      "fWaveAlpha=0",
      "shapecode_0_enabled=1",
      "shapecode_1_enabled=1",
      "shapecode_1_textured=1",
      "shapecode_1_num_inst=2",
      "shapecode_1_border_a=1",
    ].join("\n"),
    undefined,
    undefined,
    "authentic",
    "bounded",
  );
  expect(scene.stages.map((s) => [s.read, s.target])).toEqual([
    ["previous", "target:warp"],
    ["none", "target:warp"],
    ["none", "target:warp"],
    ["previous", "target:warp"],
    ["none", "target:warp"],
    ["previous", "target:warp"],
    ["none", "target:warp"],
    ["target:warp", "history"],
    ["current", "screen"],
  ]);
  expect(scene.stages.slice(1, 7).every((s) => s.loadIntermediate)).toBe(true);
  expect(scene.stages[3]).toBe(scene.stages[5]);
});
