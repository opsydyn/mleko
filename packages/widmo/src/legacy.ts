import { createAnalysis, fillFixture } from "@widmo/audio";
import type { FrameInput, Stage } from "@widmo/webgpu";
import { legacyGeometry } from "./legacy-geometry";
import { imageStage, blurStages } from "./legacy-gpu";
import { legacyPreset } from "./legacy-preset";
import { shaderBody } from "./milk-shader";
import { registers } from "./eel";
export function programmableMilk(
  source: string,
  readTrack?: () => ((pcm: Float32Array) => number) | undefined,
  zoomTrim: () => number = () => 1,
) {
  const preset = legacyPreset(source),
    v = preset.values;
  const comp = preset.text("comp"),
    warp = preset.text("warp");
  if (!comp) throw new Error("Missing composite shader body");
  if ((v.psversion_warp ?? 0) > 0 && !warp) throw new Error("Missing warp shader body");
  if ((v.psversion_comp ?? v.psversion ?? 0) > 4 || (v.psversion_warp ?? 0) > 4)
    throw new Error("Unsupported shader version");
  if ((v.mv_a ?? 0) !== 0 || (v.ob_a ?? 0) !== 0 || (v.ib_a ?? 0) !== 0 || v.bdarkencenter)
    throw new Error(
      "Visible borders, motion vectors or darken centre in programmable presets are unsupported",
    );
  if ((v.b1n ?? 0) !== 0 || (v.b1x ?? 1) !== 1) throw new Error("Unsupported custom blur range");
  if (/\bGetBlur1\s*\(/.test(warp)) throw new Error("Warp-stage blur sampling is unsupported");
  const blur = /\bGetBlur1\s*\(/.test(comp);
  const geometry = legacyGeometry(preset),
    stages: Stage[] = [
      imageStage(
        "warp",
        warp ? shaderBody(warp) : "m_ret=sampleMain(m_uv)*params.w;",
        !!v.btexwrap,
        false,
      ),
      ...(blur ? blurStages(v.b1ed ?? 0.25) : []),
      ...geometry.stages,
      imageStage("comp", shaderBody(comp), false, blur),
    ];
  const frame = preset.equations("per_frame"),
    pixel = preset.equations("per_pixel", 33 * 25),
    init = preset.equations("per_frame_init");
  const initial = {
    zoom: v.zoom ?? 1,
    zoomexp: v.fzoomexponent ?? 1,
    rot: v.rot ?? 0,
    warp: v.warp ?? 1,
    dx: v.dx ?? 0,
    dy: v.dy ?? 0,
    cx: v.cx ?? 0.5,
    cy: v.cy ?? 0.5,
    sx: v.sx ?? 1,
    sy: v.sy ?? 1,
    decay: v.fdecay ?? 0.98,
  };
  const f = registers(),
    p = registers(),
    q = Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
    qStart = new Float64Array(32);
  const pcm = new Float32Array(1600);
  let lastWidth = 0,
    lastHeight = 0;
  let analysis = createAnalysis();
  const reset = () => {
    lastWidth = lastHeight = 0;
    analysis = createAnalysis();
    for (const r of [f, p]) for (const k of Object.keys(r)) delete r[k];
    Object.assign(f, initial);
    init(f);
    q.forEach((key, i) => {
      qStart[i] = f[key] ?? 0;
    });
    geometry.reset();
  };
  reset();
  const input: FrameInput = {
    storageFloats: geometry.floats,
    uniformFloats: 4,
    reset,
    fill(tick, w, h, u, out) {
      const frameId = tick % 120,
        read = readTrack?.();
      let time = (tick + 2) / 60;
      if (read) time = read(pcm);
      else fillFixture(frameId, pcm);
      const signal = analysis.update(pcm, tick);
      Object.assign(f, initial, {
        time,
        frame: tick + 1,
        fps: 60,
        meshx: 32,
        meshy: 24,
        pixelsx: w,
        pixelsy: h,
        aspectx: Math.min(1, w / h),
        aspecty: Math.min(1, h / w),
        bass: signal.immediate[0],
        mid: signal.immediate[1],
        treb: signal.immediate[2],
        bass_att: signal.attenuated[0],
        mid_att: signal.attenuated[1],
        treb_att: signal.attenuated[2],
      });
      q.forEach((key, i) => {
        f[key] = qStart[i]!;
      });
      frame(f);
      q.forEach((key, i) => {
        out[i] = f[key] ?? 0;
      });
      // Native blur allocation interrupts the first history draw after a resize.
      out[32] = Number(!blur || (lastWidth === w && lastHeight === h));
      lastWidth = w;
      lastHeight = h;
      u[0] = w;
      u[1] = h;
      u[2] = time;
      u[3] = f.decay! < 0.9999 ? Math.min(f.decay!, 0.9375) : f.decay!;
      const ax = Math.min(1, w / h),
        ay = Math.min(1, h / w),
        t = time * (v.fwarpanimspeed ?? 1),
        scale = 1 / (v.fwarpscale || 1);
      const a = 11.68 + 4 * Math.cos(t * 1.413 + 10),
        b = 8.77 + 3 * Math.cos(t * 1.113 + 7),
        c = 10.54 + 3 * Math.cos(t * 1.233 + 3),
        d = 11.49 + 4 * Math.cos(t * 0.933 + 5);
      Object.assign(p, f);
      const trim = zoomTrim();
      for (let j = 0; j <= 24; j++)
        for (let i = 0; i <= 32; i++) {
          const x = i / 16 - 1,
            y = j / 12 - 1;
          p.x = x * 0.5 * ax + 0.5;
          p.y = -y * 0.5 * ay + 0.5;
          p.rad = Math.hypot(x * ax, y * ay);
          p.ang = Math.atan2(y * ay, x * ax);
          p.zoom = f.zoom!;
          p.zoomexp = f.zoomexp!;
          p.warp = f.warp!;
          p.rot = f.rot!;
          p.cx = f.cx!;
          p.cy = f.cy!;
          p.dx = f.dx!;
          p.dy = f.dy!;
          p.sx = f.sx!;
          p.sy = f.sy!;
          pixel(p);
          const zoom = Math.pow(p.zoom * trim, Math.pow(p.zoomexp, p.rad * 2 - 1));
          let ux = ((x * ax * 0.5) / zoom + 0.5 - p.cx) / p.sx,
            uy = ((y * ay * 0.5) / zoom + 0.5 - p.cy) / p.sy;
          ux +=
            p.warp *
            0.0035 *
            (Math.sin(t * 0.333 + scale * (x * a - y * d)) +
              Math.cos(t * 0.753 - scale * (x * b - y * c)));
          uy +=
            p.warp *
            0.0035 *
            (Math.cos(t * 0.375 - scale * (x * c + y * b)) +
              Math.sin(t * 0.825 + scale * (x * a + y * d)));
          const co = Math.cos(p.rot),
            si = Math.sin(p.rot),
            at = 33 + (j * 33 + i) * 2;
          out[at] = (ux * co - uy * si + p.cx - p.dx - 0.5) / ax + 0.5 + 0.5 / w;
          out[at + 1] = (ux * si + uy * co + p.cy - p.dy - 0.5) / ay + 0.5 + 0.5 / h;
        }
      for (const draw of geometry.draws) draw(f, signal, w, h, out);
    },
  };
  return { stages, input };
}
