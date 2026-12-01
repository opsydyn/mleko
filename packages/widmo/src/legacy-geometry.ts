import type { Stage } from "@widmo/webgpu";
import type { Signals } from "@widmo/audio";
import { geometryStage, meshStorage, outlineStage } from "./legacy-gpu";
import type { LegacyPreset } from "./legacy-preset";
import { registers, type Registers } from "./eel";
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
export function legacyGeometry(preset: LegacyPreset) {
  const stages: Stage[] = [],
    draws: Draw[] = [],
    resets: (() => void)[] = [];
  let floats = meshStorage;
  const reserve = (n: number) => {
    const start = floats;
    floats += n * 6;
    if (floats > 2_000_000) throw new Error("Geometry exceeds preset vertex budget");
    return start;
  };
  for (let id = 0; id < 4; id++) {
    const v = Object.assign(
      registers(),
      {
        x: 0.5,
        y: 0.5,
        rad: 0.1,
        ang: 0,
        r: 1,
        a: 1,
        g2: 1,
        border_r: 1,
        border_g: 1,
        border_b: 1,
      },
      preset.properties("shapecode_" + id + "_"),
    );
    if (!v.enabled) continue;
    if (v.textured || v.thickoutline)
      throw new Error("Unsupported textured shape or thick outline");
    const sides = Math.max(3, Math.min(100, Math.trunc(v.sides ?? 4))),
      instances = Math.max(1, Math.min(1024, Math.trunc(v.num_inst ?? 1)));
    const frame = preset.equations("shape_" + id + "_per_frame", instances),
      init = preset.equations("shape_" + id + "_init");
    const s = registers();
    const reset = () => {
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, v);
      init(s);
    };
    resets.push(reset);
    reset();
    const fill = reserve(sides * instances * 3),
      line = reserve(sides * instances * 2);
    stages.push(
      geometryStage(fill, sides * instances * 3, "triangle-list", !!v.additive),
      outlineStage(line, sides * instances, !!v.additive),
    );
    draws.push((f, _signal, w, h, out) => {
      let a = fill,
        b = line;
      for (let i = 0; i < instances; i++) {
        inherit(s, f);
        Object.assign(s, v);
        s.instance = i;
        frame(s);
        const cx = 2 * s.x! - 1,
          cy = 2 * s.y! - 1,
          r = s.rad!,
          aspect = Math.min(1, h / w);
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
        let x = cx + r * Math.cos(s.ang! + Math.PI / 4) * aspect,
          y = cy - r * Math.sin(s.ang! + Math.PI / 4);
        for (let j = 1; j <= sides; j++) {
          const theta = s.ang! + Math.PI / 4 + (2 * Math.PI * j) / sides,
            xx = cx + r * Math.cos(theta) * aspect,
            yy = cy - r * Math.sin(theta);
          a = write(a, cx, cy, false, false);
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
    if (!v.enabled) continue;
    if (v.bspectrum) throw new Error("Spectrum custom waveform is unsupported");
    const sep = Math.trunc(v.sep ?? 0),
      count = Math.min(480, Math.trunc(v.samples ?? 480)) - sep;
    if (sep < 0 || count < 2) throw new Error("Invalid custom waveform sample count");
    const start = reserve(count),
      frame = preset.equations("wave_" + id + "_per_frame"),
      point = preset.equations("wave_" + id + "_per_point", count),
      init = preset.equations("wave_" + id + "_init");
    const s = registers(),
      p = registers(),
      left = new Float32Array(count),
      right = new Float32Array(count);
    const reset = () => {
      for (const r of [s, p]) for (const k of Object.keys(r)) delete r[k];
      Object.assign(s, v);
      init(s);
    };
    resets.push(reset);
    reset();
    stages.push(
      geometryStage(
        start,
        count,
        v.busedots ? "point-list" : "line-strip",
        !!v.badditive,
        true,
        v.bdrawthick && !v.busedots ? 4 : 1,
      ),
    );
    draws.push((f, signal, w, h, out) => {
      inherit(s, f);
      Object.assign(s, v);
      frame(s);
      inherit(p, s);
      for (let i = 1; i <= 8; i++) p["t" + i] = s["t" + i] ?? 0;
      const mix = Math.sqrt(0.98 * (v.smoothing ?? 0)),
        scale = (v.scaling ?? 1) * (preset.values.fwavescale ?? 1) * 0.004;
      function smooth(src: Float32Array, dst: Float32Array, offset: number) {
        dst[0] = src[offset]!;
        for (let i = 1; i < count; i++) dst[i] = (1 - mix) * src[offset + i]! + mix * dst[i - 1]!;
        for (let i = count - 2; i >= 0; i--) dst[i] = (1 - mix) * dst[i]! + mix * dst[i + 1]!;
      }
      const base = Math.trunc((480 - count) / 2),
        shift = Math.trunc(sep / 2);
      smooth(signal.left, left, base - shift);
      smooth(signal.right, right, base + shift);
      for (let i = 0; i < count; i++) {
        p.sample = i / (count - 1);
        p.value1 = left[i]! * scale;
        p.value2 = right[i]! * scale;
        p.x = 0.5 + p.value1;
        p.y = 0.5 + p.value2;
        p.r = s.r ?? 1;
        p.g = s.g ?? 1;
        p.b = s.b ?? 1;
        p.a = s.a ?? 1;
        point(p);
        const at = start + 6 * i;
        out[at] = (2 * p.x - 1) * Math.max(1, h / w);
        out[at + 1] = (2 * p.y - 1) * Math.max(1, w / h);
        out[at + 2] = color(p.r);
        out[at + 3] = color(p.g);
        out[at + 4] = color(p.b);
        out[at + 5] = color(p.a);
      }
    });
  }
  if (preset.values.fwavealpha && preset.values.nwavemode === 2) {
    const start = reserve(480);
    const v = preset.values;
    stages.push(
      geometryStage(
        start,
        480,
        v.bwavedots ? "point-list" : "line-strip",
        !!v.badditivewaves,
        true,
      ),
    );
    const left = new Float32Array(512),
      right = new Float32Array(480);
    draws.push((_f, signal, w, h, out) => {
      let l = 0,
        r = 0;
      const smooth = v.fwavesmoothing ?? 0.75;
      for (let i = 0; i < 480; i++) {
        const scale = (v.fwavescale ?? 1) / 128;
        l = i ? smooth * l + (1 - smooth) * signal.left[i]! * scale : signal.left[0]! * scale;
        r = i ? smooth * r + (1 - smooth) * signal.right[i]! * scale : signal.right[0]! * scale;
        left[i] = l;
        right[i] = r;
      }
      const size = Math.max(w, h),
        alpha =
          v.fwavealpha! *
          (size <= 256
            ? 0.07
            : size <= 512
              ? 0.09
              : size <= 1024
                ? 0.11
                : size <= 2048
                  ? 0.13
                  : 0.15);
      for (let i = 0; i < 480; i++) {
        const at = start + i * 6;
        out[at] = right[i]! * Math.min(1, h / w) + (v.wave_x ?? 0.5) * 2 - 1;
        out[at + 1] = -left[i + 32]! * Math.min(1, w / h) - (v.wave_y ?? 0.5) * 2 + 1;
        out[at + 2] = v.wave_r ?? 1;
        out[at + 3] = v.wave_g ?? 1;
        out[at + 4] = v.wave_b ?? 1;
        out[at + 5] = alpha;
      }
    });
  } else if (preset.values.fwavealpha)
    throw new Error("Unsupported visible default waveform mode " + preset.values.nwavemode);
  return { stages, floats, draws, reset: () => resets.forEach((fn) => fn()) };
}
