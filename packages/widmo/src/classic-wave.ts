import type { Stage } from "@widmo/webgpu";
import type { Signals } from "@widmo/audio";
import type { Registers } from "./eel";
import { geometryStage } from "./legacy-gpu";

function lineEndpoints(angle: number, offset: number) {
  const ux = Math.cos(angle),
    uy = Math.sin(angle),
    cx = offset * Math.cos(angle + 1.57),
    cy = offset * Math.sin(angle + 1.57);
  let low = -3,
    high = 3;
  for (const [origin, delta] of [
    [cx, ux],
    [cy, uy],
  ] as const) {
    if (Math.abs(delta) < 1e-9) continue;
    const a = (-1.1 - origin) / delta,
      b = (1.1 - origin) / delta;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
  }
  return {
    x: cx + ux * low,
    y: cy + uy * low,
    dx: ux * (high - low),
    dy: uy * (high - low),
    nx: Math.cos(angle + 1.57),
    ny: Math.sin(angle + 1.57),
  };
}
export function classicWave(v: Registers, reserve: (n: number) => number) {
  const mode = v.nwavemode ?? 0;
  if (!Number.isInteger(mode) || mode < 0 || mode > 8)
    throw new Error("Unsupported visible default waveform mode " + mode);
  const count = [240, 240, 480, 480, 480, 480, 240, 240, 256][mode]!,
    loop = mode < 2 && !v.bwavedots;
  const samples = (w: number) =>
    mode === 4 || mode === 6 || mode === 7 ? (count > w / 3 ? count / 3 : count) : count;
  const offsets = Array.from({ length: mode === 7 ? 2 : 1 }, () => reserve(count + 1));
  const stages: Stage[] = offsets.map((start) => {
    const s = geometryStage(
      start,
      count,
      v.bwavedots ? "point-list" : "line-strip",
      !!v.badditivewaves,
      mode === 4
        ? "derivative-line"
        : mode === 2 || mode === 3
          ? "centered-spiro"
          : mode === 7
            ? "row-aligned-line"
            : "smoothed",
      v.bwavethick || v.bwavedots ? 4 : 1,
      loop,
      2,
    );
    return { ...s, vertices: (w: number) => 2 * samples(w) - 1 + Number(loop) };
  });
  const left = new Float32Array(512),
    right = new Float32Array(512);
  const scaled = (source: Float32Array, target: Float32Array) => {
    const gain = (v.fwavescale ?? 1) / 128,
      smooth = v.fwavesmoothing ?? 0.75;
    target[0] = source[0]! * gain;
    // projectM overwrites only the 480 PCM entries before filtering its persistent buffer.
    for (let i = 1; i < 512; i++)
      target[i] =
        (i < source.length ? source[i]! : target[i]!) * gain * (1 - smooth) +
        target[i - 1]! * smooth;
  };
  const draw = (f: Registers, signal: Signals, w: number, h: number, out: Float32Array) => {
    scaled(mode === 8 ? signal.spectrumLeft : signal.left, left);
    scaled(mode === 8 ? signal.spectrumRight : signal.right, right);
    const n = samples(w),
      cx = 2 * f.wave_x! - 1,
      cy = 2 * f.wave_y! - 1,
      aspectX = Math.min(1, w / h),
      aspectY = Math.min(1, h / w),
      t = f.time!;
    let m = f.wave_mystery!;
    if ([0, 1, 4].includes(mode) && m !== 1) m -= 2 * Math.floor((m + 1) / 2);
    const size = Math.max(w, h),
      tier = size <= 256 ? 0 : size <= 512 ? 1 : size <= 1024 ? 2 : size <= 2048 ? 3 : 4;
    let alpha = f.wave_a!;
    if (mode === 2 || mode === 5) alpha *= [0.07, 0.09, 0.11, 0.13, 0.15][tier]!;
    if (mode === 3) alpha *= [0.075, 0.15, 0.22, 0.33, 0.44][tier]! * 1.3 * f.treb! ** 2;
    if (v.bmodwavealphabyvolume) {
      const lo = v.fmodwavealphastart ?? 0.75,
        hi = v.fmodwavealphaend ?? 0.95;
      alpha =
        f.wave_a! *
        (signal.volume <= lo ? 0 : signal.volume >= hi ? 1 : (signal.volume - lo) / (hi - lo));
    }
    alpha = Math.max(0, Math.min(1, alpha));
    const peak = Math.max(f.wave_r!, f.wave_g!, f.wave_b!),
      gain = f.wave_brighten! > 0 && peak > 0.01 ? 1 / peak : 1;
    const r = f.wave_r! * gain,
      g = f.wave_g! * gain,
      b = f.wave_b! * gain;
    const rot = t * 0.3,
      cs = Math.cos(rot),
      sn = Math.sin(rot),
      sampleOffset = (480 - n) / 2;
    const edge = mode >= 6 ? lineEndpoints(mode === 6 ? 1.57 + m : 1.57 * m, cx) : undefined;
    for (let ch = 0; ch < offsets.length; ch++) {
      const start = offsets[ch]!;
      for (let i = 0; i < n; i++) {
        let x = 0,
          y = 0;
        switch (mode) {
          case 0:
          case 1: {
            let radius = mode === 0 ? 0.5 + 0.4 * right[i + 120]! + m : 0.53 + 0.43 * right[i]! + m;
            if (mode === 0 && i < 24) {
              const mix = 0.5 - 0.5 * Math.cos((i / 24) * 3.1416);
              radius = radius * mix + (0.5 + 0.4 * right[i + 360]! + m) * (1 - mix);
            }
            const angle = mode === 0 ? (i / 240) * 6.28 + t * 0.2 : left[i + 32]! * 1.57 + t * 2.3;
            x = cx + radius * Math.cos(angle) * aspectY;
            y = cy + radius * Math.sin(angle) * aspectX;
            break;
          }
          case 2:
          case 3:
            x = cx + right[i]! * aspectY;
            y = cy + left[i + 32]! * aspectX;
            break;
          case 4: {
            x = -1 + (2 * i) / n + cx + right[i + 25 + sampleOffset]! * 0.44;
            y = left[i + sampleOffset]! * 0.47 + cy;
            if (i > 1) {
              const weight = 0.45 + 0.5 * (m * 0.5 + 0.5),
                k = start + 6 * i;
              x = (1 - weight) * x + weight * (2 * out[k - 6]! - out[k - 12]!);
              y = (1 - weight) * y - weight * (2 * out[k - 5]! - out[k - 11]!);
            }
            break;
          }
          case 5: {
            const a = right[i]! * left[i + 32]! + left[i]! * right[i + 32]!,
              b = right[i]! ** 2 - left[i + 32]! ** 2;
            x = cx + (a * cs - b * sn) * aspectY;
            y = cy + (a * sn + b * cs) * aspectX;
            break;
          }
          default: {
            const amp =
              mode === 8
                ? 0.1 * Math.log(left[2 * i]! + left[2 * i + 1]!)
                : (ch === 0 ? left : right)[i + sampleOffset]! * 0.25 +
                  (mode === 7 ? (ch === 0 ? 1 : -1) * f.wave_y! ** 2 : 0);
            x = edge!.x + (edge!.dx * i) / n + edge!.nx * amp;
            y = edge!.y + (edge!.dy * i) / n + edge!.ny * amp;
          }
        }
        const at = start + 6 * i;
        out[at] = x;
        out[at + 1] = -y;
        out[at + 2] = r;
        out[at + 3] = g;
        out[at + 4] = b;
        out[at + 5] = alpha;
      }
      out.copyWithin(start + 6 * n, start + 6 * (n - 1), start + 6 * n);
    }
  };
  return {
    stages,
    draw,
    reset: () => {
      left.fill(0);
      right.fill(0);
    },
  };
}
