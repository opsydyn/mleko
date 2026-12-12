import type { Stage } from "@widmo/webgpu";
import type { Signals } from "@widmo/audio";
import type { Registers } from "./eel";
import { fma32 } from "./float32";
import { geometryStage } from "./legacy-gpu";
import { classicWaveY, type MilkProfile } from "./fidelity";

const f = Math.fround;
// projectM's circle constants, as its float32 arithmetic holds them.
const circleGain = f(0.4),
  circleStep = f(1 / 240),
  circleTurn = f(6.28),
  circleSpin = f(0.2);
// The derivative line's sample gains.
const derivativeHeight = f(0.47),
  derivativeSway = f(0.44);
// The circle's first tenth blends into its far end so the loop closes. The weights depend only
// on the vertex index.
const circleBlend = Float32Array.from({ length: 24 }, (_, i) =>
  fma32(f(Math.cos(f(f(i / f(240 * f(0.1))) * f(3.1416)))), -0.5, 0.5),
);

// Clip each endpoint against the other, in projectM LineBase order. Rounding
// just the final position moves samples across the rasterizer's pixel grid.
function clippedLine(angle: number, offset: number, count: number) {
  const turn = f(1.57),
    normal = f(angle + turn),
    bound = f(1.1);
  const dx = f(Math.cos(angle)),
    dy = f(Math.sin(angle));
  const endpoint = (length: number) => ({
    x: fma32(offset, f(Math.cos(normal)), f(dx * length)),
    y: fma32(offset, f(Math.sin(normal)), f(dy * length)),
  });
  const start = endpoint(-3),
    end = endpoint(3);
  function clip(p: typeof start, other: typeof start) {
    for (const axis of ["x", "y"] as const) {
      const coordinate = p[axis];
      if (Math.abs(coordinate) <= bound) continue;
      const limit = coordinate > 0 ? bound : -bound;
      const t = f(f(limit - other[axis]) / f(coordinate - other[axis]));
      p.x = fma32(f(p.x - other.x), t, other.x);
      p.y = fma32(f(p.y - other.y), t, other.y);
    }
  }
  clip(start, end);
  clip(end, start);
  const stepX = f(f(end.x - start.x) / count),
    stepY = f(f(end.y - start.y) / count);
  const direction = f(f(Math.atan2(stepY, stepX)) + turn);
  return { ...start, dx: stepX, dy: stepY, nx: f(Math.cos(direction)), ny: f(Math.sin(direction)) };
}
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
export function classicWave(
  v: Registers,
  reserve: (n: number) => number,
  profile: MilkProfile = "authentic",
  scaleWaves = false,
) {
  const historical = profile === "projectm-4.1.3";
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
      mode === 4 ? "derivative-line" : mode === 2 || mode === 3 ? "centered-spiro" : "smoothed",
      v.bwavethick || v.bwavedots ? 4 : 1,
      loop,
      2,
      classicWaveY(profile) === 1,
      scaleWaves,
    );
    return { ...s, vertices: (w: number) => 2 * samples(w) - 1 + Number(loop) };
  });
  const left = new Float32Array(512),
    right = new Float32Array(512);
  const scaled = (source: Float32Array, target: Float32Array) => {
    // projectM scales and filters in float32 and fuses the new sample's product into the sum.
    const gain = f((v.fwavescale ?? 1) / 128),
      smooth = f(v.fwavesmoothing ?? 0.75),
      fresh = f(gain * f(1 - smooth));
    target[0] = source[0]! * gain;
    // projectM overwrites only the 480 PCM entries before filtering its persistent buffer.
    for (let i = 1; i < 512; i++)
      target[i] = fma32(
        i < source.length ? source[i]! : target[i]!,
        fresh,
        f(target[i - 1]! * smooth),
      );
  };
  const draw = (frame: Registers, signal: Signals, w: number, h: number, out: Float32Array) => {
    scaled(mode === 8 ? signal.spectrumLeft : signal.left, left);
    scaled(mode === 8 ? signal.spectrumRight : signal.right, right);
    const n = samples(w),
      // projectM holds the centre, aspect, time and mystery parameter as float32 values.
      cx = f(2 * f(frame.wave_x!) - 1),
      cy = f(2 * f(frame.wave_y!) - 1),
      aspectX = f(Math.min(1, w / h)),
      aspectY = f(Math.min(1, h / w)),
      t = f(frame.time!);
    let m = f(frame.wave_mystery!);
    // 4.1.3 wrapped even in-range values, rounding them again in float32.
    if ((mode === 0 || mode === 1 || mode === 4) && (historical ? m !== 1 : Math.abs(m) > 1)) {
      const half = f(m * 0.5 + 0.5);
      m = f(Math.abs(f(half - Math.floor(half))) * 2 - 1);
    }
    const size = Math.max(w, h),
      tier = size <= 256 ? 0 : size <= 512 ? 1 : size <= 1024 ? 2 : size <= 2048 ? 3 : 4;
    // projectM holds the alpha and the colour as floats and rounds after each operation. One
    // rounding of the float64 result can land on the neighbouring float32, which moves a
    // blended pixel by a level where the blend falls on a tie.
    const opacity = f(frame.wave_a!);
    let alpha = opacity;
    if (mode === 2 || mode === 5) alpha = f(alpha * f([0.07, 0.09, 0.11, 0.13, 0.15][tier]!));
    if (mode === 3) {
      const treb = f(frame.treb!);
      alpha = f(alpha * f([0.075, 0.15, 0.22, 0.33, 0.44][tier]!));
      alpha = f(f(alpha * f(1.3)) * f(treb * treb));
    }
    if (v.bmodwavealphabyvolume) {
      const lo = f(v.fmodwavealphastart ?? 0.75),
        hi = f(v.fmodwavealphaend ?? 0.95),
        volume = f(signal.volume);
      // The volume fade starts again from the preset's opacity, dropping the mode's scale.
      alpha =
        volume <= lo ? 0 : volume >= hi ? opacity : f(opacity * f(f(volume - lo) / f(hi - lo)));
    }
    alpha = Math.max(0, Math.min(1, alpha));
    const red = f(frame.wave_r!),
      green = f(frame.wave_g!),
      blue = f(frame.wave_b!),
      peak = Math.max(red, green, blue),
      brighten = frame.wave_brighten! > 0 && peak > f(0.01);
    const r = brighten ? f(red / peak) : red,
      g = brighten ? f(green / peak) : green,
      b = brighten ? f(blue / peak) : blue;
    const inverseSamples = f(1 / n),
      momentum = f(f(0.45) + 0.5 * f(m * 0.5 + 0.5)),
      fresh = f(1 - momentum);
    const rot = t * 0.3,
      cs = Math.cos(rot),
      sn = Math.sin(rot),
      sampleOffset = (480 - n) / 2;
    const edge =
      !historical && mode === 6
        ? clippedLine(f(f(1.57) * m), cx, n)
        : mode >= 6
          ? lineEndpoints(historical && mode === 6 ? 1.57 + m : 1.57 * m, cx)
          : undefined;
    for (let ch = 0; ch < offsets.length; ch++) {
      const start = offsets[ch]!;
      for (let i = 0; i < n; i++) {
        let x = 0,
          y = 0;
        switch (mode) {
          case 0: {
            // Each step is rounded to float32 where projectM's compiled Circle rounds it, and
            // fused where it fuses. Over 120 frames of one preset this reproduced all but 17
            // of projectM's 28,800 vertices; those 17 come from its platform sine and cosine.
            let radius = f(fma32(right[i + 120]!, circleGain, 0.5) + m);
            if (i < 24) {
              const mix = circleBlend[i]!,
                far = f(m + fma32(right[i + 360]!, circleGain, 0.5));
              radius = fma32(far, f(1 - mix), f(mix * radius));
            }
            const angle = fma32(f(circleStep * i), circleTurn, f(t * circleSpin));
            x = fma32(aspectY, f(f(Math.cos(angle)) * radius), cx);
            y = fma32(aspectX, f(f(Math.sin(angle)) * radius), cy);
            break;
          }
          case 1: {
            if (!historical) {
              const radius = f(fma32(f(0.43), right[i]!, f(0.53)) + m);
              const angle = fma32(left[i + 32]!, f(1.57), f(t * f(2.3)));
              x = fma32(f(radius * f(Math.cos(angle))), aspectY, cx);
              y = fma32(f(radius * f(Math.sin(angle))), aspectX, cy);
              break;
            }
            const radius = 0.53 + 0.43 * right[i]! + m,
              angle = left[i + 32]! * 1.57 + t * 2.3;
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
            // projectM computes each step in float32 and fuses the sample's product into the
            // sum, and the vertex's product into the momentum term. Over 120 frames of one
            // preset this reproduced all 76,560 of its smoothed coordinates.
            x = f(f(2 * f(i * inverseSamples) - 1) + cx);
            y = fma32(left[i + sampleOffset]!, derivativeHeight, cy);
            x = fma32(right[i + 25 + sampleOffset]!, derivativeSway, x);
            if (i > 1) {
              const k = start + 6 * i;
              x = fma32(x, fresh, f(momentum * f(2 * out[k - 6]! - out[k - 12]!)));
              y = fma32(y, fresh, f(momentum * f(out[k - 11]! - 2 * out[k - 5]!)));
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
            if (!historical && mode === 6) {
              const amp = left[i + sampleOffset]! * 0.25;
              x = fma32(edge!.nx, amp, fma32(edge!.dx, i, edge!.x));
              y = fma32(edge!.ny, amp, fma32(edge!.dy, i, edge!.y));
              break;
            }
            const amp =
              mode === 8
                ? 0.1 * Math.log(left[2 * i]! + left[2 * i + 1]!)
                : (ch === 0 ? left : right)[i + sampleOffset]! * 0.25 +
                  (mode === 7 ? (ch === 0 ? 1 : -1) * frame.wave_y! ** 2 : 0);
            x = edge!.x + (edge!.dx * i) / n + edge!.nx * amp;
            y = edge!.y + (edge!.dy * i) / n + edge!.ny * amp;
          }
        }
        const at = start + 6 * i;
        out[at] = x;
        // Mode 4 reads previous vertices in this basis. Project the completed wave on the GPU.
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
