import type { Stage } from "@widmo/webgpu";
import type { Signals } from "@widmo/audio";
import {
  texturedShapeStage,
  geometryStage,
  flipRows,
  flippedRows,
  borderStart,
  borderNames,
  outlineStage,
} from "./legacy-gpu";
import type { LegacyPreset } from "./legacy-preset";
import { registers, type Registers } from "./eel";
import { fma32, sincosf } from "./float32";
type Draw = (frame: Registers, signal: Signals, w: number, h: number, out: Float32Array) => void;
const colorPeriod = Math.fround(256 / 255);
const color = (n: number) =>
  Math.fround(Math.fround((Math.fround(n) % colorPeriod) + colorPeriod) % colorPeriod);
const inherited = [
  "time",
  "frame",
  "fps",
  "progress",
  "bass",
  "bass_att",
  "mid",
  "mid_att",
  "treb",
  "treb_att",
  ...Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
];
const inherit = (target: Registers, source: Registers) => {
  for (const key of inherited) target[key] = source[key] ?? 0;
};
import { classicWave } from "./classic-wave";
import type { MilkProfile } from "./fidelity";
export function legacyGeometry(
  preset: LegacyPreset,
  profile: MilkProfile,
  drawOnWarp = false,
  scaleWaves = false,
) {
  const scaled = drawOnWarp && scaleWaves;
  const stages: Stage[] = [],
    draws: Draw[] = [],
    shapeResets: ((load: Registers) => void)[] = [],
    waveResets: ((load: Registers) => void)[] = [];
  let blurSamplerBound = false;
  let floats = borderStart + borderNames.length;
  const reserve = (n: number) => {
    const start = floats;
    floats += n * 6;
    if (floats > 2_000_000) throw new Error("Geometry exceeds preset vertex budget");
    return start;
  };
  // projectM executes init equations even for disabled slots. Their random draws
  // advance the shared stream without producing any geometry.
  function disabledInit(key: string, resets: ((load: Registers) => void)[], initial: Registers) {
    if (/\brand\s*\(/i.test(preset.text(key))) {
      const init = preset.equations(key);
      resets.push(() => init(Object.assign(registers(), initial)));
    }
  }
  for (let id = 0; id < 4; id++) {
    const v = Object.assign(
      registers(),
      {
        x: 0.5,
        y: 0.5,
        rad: Math.fround(0.1),
        ang: 0,
        tex_ang: 0,
        tex_zoom: 1,
        r: 1,
        a: 1,
        g2: 1,
        border_r: 1,
        border_g: 1,
        border_b: 1,
      },
      preset.properties("shapecode_" + id + "_"),
    );
    if (!v.enabled) {
      disabledInit("shape_" + id + "_init", shapeResets, v);
      continue;
    }
    const sides = Math.max(3, Math.min(100, Math.trunc(v.sides ?? 4))),
      instances = Math.max(1, Math.min(1024, Math.trunc(v.num_inst ?? 1)));
    const frame = preset.equations("shape_" + id + "_per_frame", instances),
      init = preset.equations("shape_" + id + "_init");
    const dynamicSides = frame.writes.has("sides");
    const dynamicBlend = frame.writes.has("additive");
    const dynamicTexture = frame.writes.has("textured");
    const animated = dynamicSides || dynamicBlend || dynamicTexture;
    const initialTemps = registers();
    if (animated) {
      v.sides ??= sides;
      v.num_inst = instances;
      v.thick = Number(!!v.thickoutline);
      for (const name of ["additive", "textured", "g", "b", "r2", "b2", "a2", "border_a"])
        v[name] ??= 0;
    }
    const s = registers();
    const reset = (load: Registers) => {
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, v, load);
      init(s);
      if (animated) {
        for (let t = 1; t <= 8; t++) initialTemps["t" + t] = s["t" + t] ?? 0;
      }
    };
    shapeResets.push(reset);
    const capacity = dynamicSides ? 100 : sides;
    const fill = reserve(capacity * instances * 3);
    const line = reserve(capacity * instances * 2);
    const interleave =
      animated ||
      (instances > 1 &&
        (!!v.border_a || frame.writes.has("border_a") || init.writes.has("border_a")));
    const texture = v.textured || interleave ? reserve(instances) : undefined;
    // projectM computes each textured corner's coordinate on the CPU in float32.
    const corners = texture !== undefined ? reserve(Math.ceil((capacity * instances) / 3)) : 0;
    if (interleave && texture !== undefined) {
      // Each instance's fill precedes its outline and the next instance's fill.
      // The same stages and pipelines serve every occurrence in the scene.
      const variants: Stage[] = [];
      const addRange = (
        stage: Stage,
        multiplier: number,
        additive: boolean,
        textured?: boolean,
      ) => {
        variants.push({
          ...stage,
          vertexRange: {
            stride: capacity * multiplier,
            count: (data, instance) => {
              const k = texture + 6 * instance;
              if ((data[k + 3] !== 0) !== additive) return 0;
              if (textured !== undefined && (data[k + 4] !== 0) !== textured) return 0;
              return data[k + 2]! * multiplier;
            },
          },
        });
      };
      for (const additive of dynamicBlend ? [false, true] : [!!v.additive]) {
        for (const textured of dynamicTexture ? [false, true] : [!!v.textured]) {
          const stage = textured
            ? texturedShapeStage(fill, texture, capacity, 1, additive, dynamicSides, corners)
            : geometryStage(fill, capacity * 3, "triangle-list", additive);
          addRange(stage, 3, additive, textured);
        }
        addRange(
          outlineStage(line, capacity, additive, !!v.thickoutline, profile === "authentic"),
          6,
          additive,
        );
      }
      for (let i = 0; i < instances; i++) stages.push(...variants);
    } else {
      stages.push(
        texture !== undefined
          ? texturedShapeStage(fill, texture, sides, instances, !!v.additive, false, corners)
          : geometryStage(fill, sides * instances * 3, "triangle-list", !!v.additive),
        outlineStage(line, sides * instances, !!v.additive, !!v.thickoutline, drawOnWarp),
      );
    }
    draws.push((f, _signal, w, h, out) => {
      for (let i = 0; i < instances; i++) {
        inherit(s, f);
        Object.assign(s, v);
        if (animated) Object.assign(s, initialTemps);
        s.instance = i;
        frame(s);
        const count = dynamicSides ? Math.max(3, Math.min(100, Math.trunc(s.sides!))) : sides;
        let a = fill + i * capacity * 18;
        let b = line + i * capacity * 12;
        if (texture !== undefined) {
          // projectM unbinds the blur sampler after the first textured instance.
          const textured = Math.trunc(s.textured ?? 0) !== 0;
          out[texture + i * 6 + 5] = Number(textured && blurSamplerBound);
          if (textured) blurSamplerBound = false;
          out[texture + i * 6] = s.tex_ang!;
          out[texture + i * 6 + 1] = s.tex_zoom!;
          const f32 = Math.fround,
            pi = f32(Math.PI),
            zoom = f32(s.tex_zoom!),
            turn = f32(s.tex_ang!),
            aspectY = f32(w > h ? h / w : 1);
          for (let j = 0; j < count; j++) {
            const angle = f32(f32(f32(f32(f32(j / count) * pi) * 2) + turn) + f32(pi * 0.25));
            const [sine, cosine] = sincosf(angle);
            const k = corners + (i * capacity + j) * 2;
            out[k] = fma32(f32(f32(0.5 * cosine) / zoom), aspectY, 0.5);
            out[k + 1] = f32(1 - f32(0.5 - f32(f32(0.5 * sine) / zoom)));
          }
          if (interleave) {
            out[texture + i * 6 + 2] = count;
            out[texture + i * 6 + 3] = Math.trunc(s.additive ?? 0);
            out[texture + i * 6 + 4] = Math.trunc(s.textured ?? 0);
          }
        }
        const r = s.rad!;
        const write = (index: number, x: number, y: number, edge: boolean, outline: boolean) => {
          out[index] = x;
          out[index + 1] = y;
          for (let k = 0; k < 4; k++) {
            const c = "rgba"[k]!;
            const n = s[outline ? "border_" + c : edge ? c + "2" : c] ?? 0;
            out[index + 2 + k] = outline ? n : color(n);
          }
          return index + 6;
        };
        // projectM computes each corner in float32 and repeats the first to close the fan.
        const f32 = Math.fround,
          pi = f32(Math.PI),
          x0 = f32(2 * s.x! - 1),
          y0 = f32(s.y! * -2 + 1),
          radius = f32(r),
          turn = f32(s.ang!),
          aspectY = f32(w > h ? h / w : 1);
        const corner = (j: number) => {
          const angle = f32(f32(f32(f32(f32(j / count) * pi) * 2) + turn) + f32(pi * 0.25));
          const [sine, cosine] = sincosf(angle);
          return [fma32(f32(radius * cosine), aspectY, x0), -fma32(radius, sine, y0)] as const;
        };
        let [x, y] = corner(0);
        for (let j = 1; j <= count; j++) {
          const [xx, yy] = j === count ? corner(0) : corner(j);
          a = write(a, -0 + x0, -y0, false, false);
          a = write(a, x, y, true, false);
          a = write(a, xx, yy, true, false);
          b = write(b, x, y, false, true);
          b = write(b, xx, yy, false, true);
          x = xx;
          y = yy;
        }
      }
    });
  }
  for (let id = 0; id < 4; id++) {
    const v = preset.properties("wavecode_" + id + "_");
    if (!v.enabled) {
      disabledInit("wave_" + id + "_init", waveResets, v);
      continue;
    }
    const limit = v.bspectrum ? 512 : 480;
    const historical = profile === "projectm-4.1.3";
    const sep = Math.trunc(v.sep ?? 0);
    const frame = preset.equations("wave_" + id + "_per_frame");
    const dynamic = frame.writes.has("samples");
    const bounded = (n: number) => Math.max(0, Math.min(512, Math.trunc(n) || 0));
    if (!historical) v.samples = Math.trunc(v.samples ?? 512);
    const capacity = historical
      ? Math.min(limit, Math.trunc(v.samples ?? limit)) - sep
      : dynamic
        ? 512
        : bounded(v.samples!);
    if (historical && (sep < 0 || capacity < 2))
      throw new Error("Invalid custom waveform sample count");
    const f32 = Math.fround;
    const mix = f32(Math.sqrt(f32(f32(0.98) * f32(v.smoothing ?? 0))));
    const inputWeight = f32(1 - mix);
    const scale = f32(
      f32(f32(v.scaling ?? 1) * f32(preset.values.fwavescale ?? 1)) *
        f32(v.bspectrum ? 0.15 : 0.004),
    );
    // Animated draws store their active vertex count separately from point data.
    const start = reserve(capacity),
      length = dynamic ? reserve(1) : 0,
      point = preset.equations("wave_" + id + "_per_point", capacity),
      init = preset.equations("wave_" + id + "_init");
    const s = registers(),
      p = registers(),
      left = new Float32Array(capacity),
      right = new Float32Array(capacity);
    const reset = (load: Registers) => {
      for (const r of [s, p]) for (const k of Object.keys(r)) delete r[k];
      Object.assign(s, v, load);
      init(s);
    };
    waveResets.push(reset);
    if (capacity >= 2) {
      const stage = geometryStage(
        start,
        capacity,
        v.busedots ? "point-list" : "line-strip",
        !!v.badditive,
        "custom",
        v.bdrawthick && !v.busedots ? 4 : 1,
        false,
        1,
        false,
        scaled,
      );
      stages.push(
        dynamic ? { ...stage, vertexRange: { stride: 0, count: (data) => data[length]! } } : stage,
      );
    }
    draws.push((f, signal, w, h, out) => {
      inherit(s, f);
      Object.assign(s, v);
      frame(s);
      const count = dynamic ? bounded(s.samples!) : capacity;
      if (dynamic) out[length] = count < 2 ? 0 : 2 * count - 1;
      if (count < 2) return;
      const sampleStep = f32(1 / (count - 1));
      inherit(p, s);
      for (let i = 1; i <= 8; i++) p["t" + i] = s["t" + i] ?? 0;
      // 4.1.8 samples from zero. Separation trims only the top spectrum bins.
      const separation = Math.min(count - 1, Math.max(0, sep));
      const stride = historical
        ? v.bspectrum
          ? Math.floor((limit - sep) / count)
          : 1
        : v.bspectrum
          ? f32((limit - separation) / count)
          : Math.min(1, f32(limit / count));
      function smooth(src: Float32Array, dst: Float32Array, offset: number) {
        dst[0] = src[offset]!;
        for (let i = 1; i < count; i++)
          dst[i] =
            inputWeight * src[offset + Math.trunc(f32(i * stride))]! + f32(mix * dst[i - 1]!);
        for (let i = count - 2; i >= 0; i--)
          dst[i] = inputWeight * dst[i]! + f32(mix * dst[i + 1]!);
      }
      const base = historical ? Math.trunc((480 - count) / 2) : 0,
        shift = historical ? Math.trunc(sep / 2) : 0;
      smooth(v.bspectrum ? signal.spectrumLeft : signal.left, left, v.bspectrum ? 0 : base - shift);
      smooth(
        v.bspectrum ? signal.spectrumRight : signal.right,
        right,
        v.bspectrum ? 0 : base + shift,
      );
      const inverseAspectX = f32(Math.max(1, h / w));
      const inverseAspectY = f32(Math.max(1, w / h));
      for (let i = 0; i < count; i++) {
        p.sample = Math.fround(i * sampleStep);
        p.value1 = f32(left[i]! * scale);
        p.value2 = f32(right[i]! * scale);
        p.x = f32(0.5 + p.value1);
        p.y = f32(0.5 + p.value2);
        p.r = s.r ?? 1;
        p.g = s.g ?? 1;
        p.b = s.b ?? 1;
        p.a = s.a ?? 1;
        point(p);
        const at = start + 6 * i;
        out[at] = (2 * p.x - 1) * inverseAspectX;
        out[at + 1] = (2 * p.y - 1) * inverseAspectY;
        out[at + 2] = color(p.r);
        out[at + 3] = color(p.g);
        out[at + 4] = color(p.b);
        out[at + 5] = color(p.a);
      }
      if (dynamic && count < capacity) {
        const end = start + count * 6;
        out.copyWithin(end, end - 6, end);
      }
    });
  }
  if ((preset.values.fwavealpha ?? 0.8) !== 0 || /\bwave_a\s*=/i.test(preset.text("per_frame"))) {
    const wave = classicWave(preset.values, reserve, profile, scaled);
    stages.push(...wave.stages);
    waveResets.push(wave.reset);
    draws.push(wave.draw);
  }
  // Walk each run once. A shape can repeat the same fill and outline hundreds
  // of times. Preserve occurrence indices even for variants that skip a draw.
  // Warp already has native raster orientation. Keep the leading run there until
  // the first history-oriented draw. Preserve stage identity for instance offsets.
  const warpDraws: Stage[] = [];
  let firstHistory = 0;
  if (drawOnWarp) {
    const mapped = new Map<Stage, Stage>();
    while (stages[firstHistory]?.target === flippedRows) {
      const stage = stages[firstHistory++]!;
      const draw = mapped.get(stage) ?? { ...stage, target: "target:warp" as const };
      mapped.set(stage, draw);
      warpDraws.push(draw);
    }
  }
  const passes: Stage[] = [];
  const occurrences = new Map<Stage, number>();
  for (let i = firstHistory; i < stages.length;) {
    const stage = stages[i]!;
    if (stage.target !== flippedRows) {
      passes.push(stage);
      i++;
      continue;
    }
    const first = i;
    while (stages[i]?.target === flippedRows) i++;
    const group = stages.slice(first, i);
    const run = group.map((s) => {
      const occurrence = occurrences.get(s) ?? 0;
      occurrences.set(s, occurrence + 1);
      return { range: s.vertexRange, occurrence };
    });
    const gated = run.every(({ range }) => range);
    const copy = (read: Stage["read"], target: Stage["target"]): Stage =>
      gated
        ? {
            ...flipRows(read, target),
            vertexRange: {
              stride: 0,
              count: (data) =>
                run.some(({ range, occurrence }) => range!.count(data, occurrence)) ? 3 : 0,
            },
          }
        : flipRows(read, target);
    passes.push(copy("current", flippedRows), ...group, copy(flippedRows, "history"));
  }
  return {
    stages: passes,
    warpDraws,
    floats,
    draw(f: Registers, signal: Signals, w: number, h: number, out: Float32Array, blur: boolean) {
      blurSamplerBound = blur;
      for (const draw of draws) draw(f, signal, w, h, out);
    },
    // Wave and shape init equations see the frame inputs projectM holds when it loads the preset.
    reset: (load: Registers) => {
      for (const reset of waveResets) reset(load);
      for (const reset of shapeResets) reset(load);
    },
  };
}
