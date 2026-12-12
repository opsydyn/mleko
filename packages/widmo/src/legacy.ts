import { fillCompositePolar, fillHueCorners } from "./hue-shader";
import { createAnalysis, fillFixture } from "@widmo/audio";
import type { FrameInput, Stage } from "@widmo/webgpu";
import { legacyGeometry } from "./legacy-geometry";
import {
  imageStage,
  displayGeometry,
  fineHistory,
  balancedDisplay,
  flipRows,
  flippedRows,
  warpVertexStride,
  warpVertexStart,
  motionRows,
  motionStage,
  motionNames,
  motionFloats,
  motionGrid,
  motionMapStage,
  blurExtent,
  blurRanges,
  blurStages,
  borderStage,
  darkenCenterStage,
  borderStart,
  borderNames,
  presentComposite,
  presentReference,
} from "./legacy-gpu";
import { legacyPreset } from "./legacy-preset";
import { feedbackGain, warpTexelOffset, type MilkProfile } from "./fidelity";
import { allocatedBlurLevel, translatePresetStage } from "./milk-shader";
import { classicDisplay, fillDisplayShades } from "./classic-display";
import { registers } from "./eel";
import { atan2f } from "./float32";
import { fillRoamVectors } from "./shader-inputs";

// projectM divides the warp row index in float before mapping it to [-1, 1].
const warpRowPositions = Float32Array.from(
  { length: 25 },
  (_, row) => Math.fround(row / 24) * 2 - 1,
);

function warpFactor(
  time: number,
  base: number,
  amplitude: number,
  frequency: number,
  phase: number,
) {
  const f32 = Math.fround;
  return f32(f32(base) + amplitude * f32(Math.cos(f32(time * f32(frequency) + phase))));
}

export function programmableMilk(
  source: string,
  readTrack?: () => ((pcm: Float32Array) => number) | undefined,
  zoomTrim: () => number = () => 1,
  profile: MilkProfile = "authentic",
  warpRange: "native" | "bounded" = "native",
  referenceGrid: boolean | "geometry" | "fine" | "balanced" = false,
) {
  const historical = profile === "projectm-4.1.3";
  const bandDivisor = historical ? 100 : 1;
  const texelOffset = warpTexelOffset(profile);
  const preset = legacyPreset(source, profile),
    v = preset.values;
  const comp = preset.text("comp"),
    warp = preset.text("warp");
  if (!comp && (v.psversion_comp ?? v.psversion ?? 0) > 0)
    throw new Error("Missing composite shader body");
  if ((v.psversion_warp ?? 0) > 0 && !warp) throw new Error("Missing warp shader body");
  if ((v.psversion_comp ?? v.psversion ?? 0) > 4 || (v.psversion_warp ?? 0) > 4)
    throw new Error("Unsupported shader version");
  const motionAlpha = v.mv_a ?? Number(!!v.bmotionvectorson);
  const hasMotion =
    (motionAlpha >= 0.0001 && (v.nmotionvectorsx ?? 12) > 0 && (v.nmotionvectorsy ?? 9) > 0) ||
    /\bmv_\w+\s*=/i.test(preset.text("per_frame") + preset.text("per_frame_init"));

  const hasBorders = !!(
    v.ob_a ||
    v.ib_a ||
    v.bdarkencenter ||
    /\b(?:[oi]b_\w+|darken_center)\s*=/i.test(preset.text("per_frame"))
  );
  const hasCenter = !!(v.bdarkencenter || /\bdarken_center\s*=/i.test(preset.text("per_frame")));
  const geometry = legacyGeometry(preset, profile, !historical && warpRange === "bounded"),
    warpShader = translatePresetStage(warp, "warp", profile),
    compShader = translatePresetStage(comp, "comp", profile),
    warpBlur = warpShader?.blurLevels ?? [],
    compBlur = compShader?.blurLevels ?? [],
    blur = Math.max(0, ...warpBlur, ...compBlur),
    // Allocation also sees unused declarations. Only historical replay counts comments.
    allocatedBlur = Math.max(
      blur,
      warpShader ? allocatedBlurLevel(warp, profile) : 0,
      compShader ? allocatedBlurLevel(comp, profile) : 0,
    );
  const ranges = blurRanges(v, blur);
  // The composite half texel precedes the per-frame values, which keep their relative order.
  const halfTexelOffset = geometry.floats + (hasMotion ? motionFloats : 0);
  const randomOffset = halfTexelOffset + (compShader ? 2 : 0);
  const warpRandom = warpShader?.usesFrameRandom;
  const compRandom = compShader?.usesFrameRandom;
  const usesRandom = warpRandom || compRandom;
  // For version 201 a missing COMP version defaults to a programmable composite.
  const compositeDraw =
    !!compShader ||
    (v.milkdrop_preset_version === 200
      ? (v.psversion ?? 2) > 0
      : (v.milkdrop_preset_version ?? 0) > 200 && (v.psversion_comp ?? 2) > 0);
  let randomState = 1;
  function drawRandom() {
    randomState = (randomState * 16807) % 2147483647;
    return randomState;
  }
  function fillRandom(target: Float32Array, offset: number) {
    for (let lane = 0; lane < 4; lane++) target[offset + lane] = (drawRandom() % 7381) / 7380;
    // Four random matrices consume three rotation and three translation draws each.
    for (let i = 0; i < 24; i++) drawRandom();
  }
  // Each native shader constructor starts with four values, then initializes 20 matrices.
  function presetVector() {
    const lanes = Array.from({ length: 4 }, () => Math.fround((drawRandom() % 7381) / 7380));
    for (let i = 0; i < 180; i++) drawRandom();
    return lanes;
  }
  const wantsWarpVector = warpShader?.body.includes("m_rand_preset");
  const wantsCompVector = compShader?.body.includes("m_rand_preset");
  const warpVector =
    warpShader && (wantsWarpVector || wantsCompVector) ? presetVector() : undefined;
  const compVector = wantsCompVector ? presetVector() : undefined;
  const wrapOffset = /\bwrap\s*=/i.test(preset.text("per_frame").replace(/\/\/[^\n]*/g, ""))
    ? randomOffset + (usesRandom ? 8 : 0)
    : undefined;
  const frameFloats = randomOffset + (usesRandom ? 8 : 0) + Number(wrapOffset !== undefined);
  const hueOffset =
    compShader && /\bm_hue_shader\b/.test(compShader.body) ? frameFloats : undefined;
  // The classic display reads VideoEcho's four corner shades where a composite shader reads its hue.
  const shadeOffset = compShader ? undefined : frameFloats;
  const frameSize = frameFloats + (hueOffset === undefined && shadeOffset === undefined ? 0 : 12);
  const bandsOffset = /\bm_(?:bass|mid|treb)(?:_att)?\b/.test(
    (warpShader?.body ?? "") + (compShader?.body ?? ""),
  )
    ? frameSize
    : undefined;
  const storageSize = frameSize + (bandsOffset === undefined ? 0 : 6);
  const frameOffset = /\bm_frame\b/.test((warpShader?.body ?? "") + (compShader?.body ?? ""))
    ? storageSize
    : undefined;
  const radiusOffset = storageSize + Number(frameOffset !== undefined);
  // Each warp vertex's radius, then its angle, as projectM passes them to the warp shader.
  const warpRadii = /\bm_(?:rad|ang)\b/.test(warpShader?.body ?? "")
    ? new Float32Array(2 * 33 * 25)
    : undefined;
  // Each composite grid point's radius, then its angle, as projectM passes them to the composite.
  const compositeOffset = radiusOffset + (warpRadii?.length ?? 0);
  const compositeRadii = /\bm_(?:rad|ang)\b/.test(compShader?.body ?? "")
    ? new Float32Array(2 * 31 * 23)
    : undefined;
  // roam_cos, roam_sin, slow_roam_cos and slow_roam_sin, as projectM computes them each frame.
  const roamOffset = /\bm_(?:slow_)?roam_(?:cos|sin)\b/.test(
    (warpShader?.body ?? "") + (compShader?.body ?? ""),
  )
    ? compositeOffset + (compositeRadii?.length ?? 0)
    : undefined;
  const foreground = [...geometry.warpDraws, flipRows("target:warp", "history")];
  const overlays = [
    ...geometry.stages,
    ...(hasCenter
      ? [flipRows("current", flippedRows), darkenCenterStage, flipRows(flippedRows, "history")]
      : []),
    ...(hasBorders ? [borderStage] : []),
  ];
  const nativeGeometry =
    referenceGrid === "geometry" &&
    !historical &&
    warpRange === "bounded" &&
    compShader &&
    (foreground.length > 1 || overlays.length > 0);
  const composite = compShader
    ? imageStage(
        { kind: "comp", halfTexelOffset },
        compShader.body,
        false,
        compBlur,
        ranges,
        compShader.images,
        compRandom ? randomOffset + 4 : undefined,
        undefined,
        undefined,
        hueOffset,
        bandsOffset,
        compVector,
        frameOffset,
        compositeRadii ? compositeOffset : undefined,
        roamOffset,
      )
    : classicDisplay(v, frameFloats);
  const balanced = referenceGrid === "balanced";
  const fine =
    (balanced || referenceGrid === "fine") && !historical && warpRange === "bounded" && compShader;
  const warpPass = imageStage(
    { kind: "warp", texelOffset, warpRange },
    warpShader?.body,
    (v.btexwrap ?? 1) !== 0,
    warpBlur,
    ranges,
    warpShader?.images,
    warpRandom ? randomOffset : undefined,
    warpShader?.firstMain,
    wrapOffset,
    undefined,
    bandsOffset,
    wantsWarpVector ? warpVector : undefined,
    frameOffset,
    warpRadii ? radiusOffset : undefined,
    roamOffset,
  );
  const stages: Stage[] = [
    ...(hasMotion
      ? [
          motionRows(geometry.floats, false),
          motionStage(geometry.floats),
          motionRows(geometry.floats, true),
        ]
      : []),
    warpPass,
    ...(fine ? displayGeometry([...foreground, ...overlays], warpPass) : []),
    ...(nativeGeometry ? displayGeometry([...foreground, ...overlays]) : []),
    ...foreground,
    ...(hasMotion ? [motionMapStage] : []),
    ...(blur
      ? blurStages(
          v.b1ed ?? 0.25,
          ranges,
          historical ? "current" : "previous",
          !historical && warpRange === "bounded",
        )
      : []),
    ...overlays,
    ...(fine ? [fineHistory] : []),
    ...(fine && balanced ? [balancedDisplay] : []),
    fine
      ? { ...composite, displayRead: balanced ? "target:picture" : "target:fine" }
      : nativeGeometry
        ? { ...composite, displayRead: "target:picture" }
        : composite,
    ...(compShader
      ? [
          referenceGrid && !historical && warpRange === "bounded"
            ? presentReference
            : presentComposite,
        ]
      : []),
  ];
  const frame = preset.equations("per_frame"),
    pixel = preset.equations("per_pixel", 33 * 25),
    init = preset.equations("per_frame_init");
  // projectM's preset state is float32, defaults included; loading widens it into EEL doubles.
  const initial = {
    wrap: Number((v.btexwrap ?? 1) !== 0),
    mv_x: v.nmotionvectorsx ?? 12,
    mv_y: v.nmotionvectorsy ?? 9,
    mv_dx: v.mv_dx ?? 0,
    mv_dy: v.mv_dy ?? 0,
    mv_l: Math.fround(v.mv_l ?? 0.9),
    mv_r: v.mv_r ?? 1,
    mv_g: v.mv_g ?? 1,
    mv_b: v.mv_b ?? 1,
    mv_a: motionAlpha,
    ob_size: Math.fround(v.ob_size ?? 0.01),
    ib_size: Math.fround(v.ib_size ?? 0.01),
    ob_r: v.ob_r ?? 0,
    ob_g: v.ob_g ?? 0,
    ob_b: v.ob_b ?? 0,
    ob_a: v.ob_a ?? 0,
    ib_r: v.ib_r ?? 0.25,
    ib_g: v.ib_g ?? 0.25,
    ib_b: v.ib_b ?? 0.25,
    ib_a: v.ib_a ?? 0,
    darken_center: v.bdarkencenter ?? 0,
    darken: v.bdarken ?? 0,
    brighten: v.bbrighten ?? 0,
    solarize: v.bsolarize ?? 0,
    invert: v.binvert ?? 0,
    gamma: Math.fround(v.fgammaadj ?? 2),
    echo_alpha: Math.fround(v.fvideoechoalpha ?? 0),
    echo_orient: Math.trunc(v.nvideoechoorientation ?? 0),
    echo_zoom: Math.fround(v.fvideoechozoom ?? 2),
    // projectM reloads the EEL register from nWaveMode; the waveform draw uses preset state.
    wave_mode: Math.trunc(v.nwavemode ?? 0),
    wave_a: Math.fround(v.fwavealpha ?? 0.8),
    wave_r: v.wave_r ?? 1,
    wave_g: v.wave_g ?? 1,
    wave_b: v.wave_b ?? 1,
    wave_x: v.wave_x ?? 0.5,
    wave_y: v.wave_y ?? 0.5,
    wave_brighten: v.bmaximizewavecolor ?? 1,
    wave_mystery: v.fwaveparam ?? 0,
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
    decay: Math.fround(v.fdecay ?? 0.98),
  };
  const f = registers(),
    p = registers(),
    q = Array.from({ length: 32 }, (_, i) => "q" + (i + 1)),
    qStart = new Float64Array(32);
  const pcm = new Float32Array(1600);
  let lastWidth = 0,
    lastHeight = 0;
  let analysis = createAnalysis();
  // The reference harness starts projectM's clock with one 1/60 tick and adds one per frame.
  const fixtureTime = (tick: number) => (tick + 2) / 60;
  // projectM runs init equations as it loads the preset, between frames, with the clock and
  // frame inputs it holds then: the reference clock reads one frame before the first rendered
  // frame, no frame has been counted and nothing has played. A track's clock starts at zero.
  const loadInputs = () => ({
    time: readTrack?.() ? 0 : Math.fround(fixtureTime(-1)),
    frame: 0,
    fps: 60,
    progress: 0,
    meshx: 32,
    meshy: 24,
    bass: 0,
    mid: 0,
    treb: 0,
    bass_att: 0,
    mid_att: 0,
    treb_att: 0,
  });
  const reset = () => {
    lastWidth = lastHeight = 0;
    preset.resetRandom();
    if (usesRandom) {
      randomState = 1;
      // Each native shader constructor draws four preset values and 20 triples of vec3.
      const setup = 184 * (Number(!!warpShader) + Number(compositeDraw));
      for (let i = 0; i < setup; i++) drawRandom();
    }
    analysis = createAnalysis();
    for (const r of [f, p]) for (const k of Object.keys(r)) delete r[k];
    const load = loadInputs();
    Object.assign(f, initial, load);
    init(f);
    q.forEach((key, i) => {
      qStart[i] = f[key] ?? 0;
    });
    geometry.reset(load);
  };
  reset();
  const input: FrameInput = {
    storageFloats:
      compositeOffset + (compositeRadii?.length ?? 0) + (roamOffset === undefined ? 0 : 16),
    uniformFloats: 4,
    reset,
    fill(tick, w, h, u, out) {
      if (frameOffset !== undefined) out[frameOffset] = tick;
      if (compShader) {
        // projectM divides in float32; these slots round the quotient to float32.
        out[halfTexelOffset] = 0.5 / w;
        out[halfTexelOffset + 1] = 0.5 / h;
      }
      if (usesRandom) {
        if (warpShader) fillRandom(out, randomOffset);
        if (compositeDraw) fillRandom(out, randomOffset + 4);
      }
      const frameId = tick % 120,
        read = readTrack?.();
      let time = fixtureTime(tick);
      if (read) time = read(pcm);
      else fillFixture(frameId, pcm);
      if (roamOffset !== undefined) fillRoamVectors(time, out, roamOffset);
      const signal = analysis.update(pcm, tick);
      if (bandsOffset !== undefined)
        for (let i = 0; i < 3; i++) {
          out[bandsOffset + i] = signal.immediate[i]! / bandDivisor;
          out[bandsOffset + 3 + i] = signal.attenuated[i]! / bandDivisor;
        }
      const frameInputs = {
        // projectM widens its float render clock to a double when loading EEL variables.
        time: Math.fround(time),
        frame: tick,
        fps: 60,
        meshx: 32,
        meshy: 24,
        pixelsx: w,
        pixelsy: h,
        bass: signal.immediate[0],
        mid: signal.immediate[1],
        treb: signal.immediate[2],
        bass_att: signal.attenuated[0],
        mid_att: signal.attenuated[1],
        treb_att: signal.attenuated[2],
      };
      // The pixel context receives clock, audio and viewport values before frame code runs.
      // Its user variables persist in their own bank between vertices and frames.
      const ax = Math.min(1, w / h);
      const ay = Math.min(1, h / w);
      Object.assign(p, frameInputs);
      p.aspectx = Math.fround(ax);
      p.aspecty = Math.fround(ay);
      p.progress = 0;
      Object.assign(f, initial, frameInputs);
      // projectM exposes inverse aspect ratios only in the frame equation context.
      f.aspectx = Math.fround(1 / p.aspectx);
      f.aspecty = Math.fround(1 / p.aspecty);
      q.forEach((key, i) => {
        f[key] = qStart[i]!;
      });
      frame(f);
      // VideoEcho reads static preset values. The EEL registers are clamped after frame code.
      f.gamma = Math.max(0, Math.min(8, f.gamma!));
      f.echo_zoom = Math.max(0.001, Math.min(1000, f.echo_zoom!));
      if (wrapOffset !== undefined) out[wrapOffset] = Number(f.wrap! > 0.0001);
      if (hasMotion) {
        motionNames.forEach((key, i) => {
          out[geometry.floats + i] =
            key === "mv_a" && (lastWidth !== w || lastHeight !== h) ? 0 : f[key]!;
        });
        motionGrid(
          { x: f.mv_x!, y: f.mv_y!, dx: f.mv_dx!, dy: f.mv_dy! },
          out,
          geometry.floats + motionNames.length,
        );
      }
      if (hasBorders)
        borderNames.forEach((name, i) => {
          out[borderStart + i] = f[name]!;
        });
      q.forEach((key, i) => {
        p[key] = f[key] ?? 0;
        out[i] = p[key];
      });
      // projectM loses the history binding when its first blur framebuffer changes size.
      const blurResized =
        allocatedBlur &&
        (lastWidth !== w || lastHeight !== h) &&
        (lastWidth === 0 ||
          blurExtent(w, 2, 16) !== blurExtent(lastWidth, 2, 16) ||
          blurExtent(h, 2, 4) !== blurExtent(lastHeight, 2, 4));
      out[32] = Number(!blurResized);
      if (warpRadii) {
        if (w !== lastWidth || h !== lastHeight) {
          // projectM stores hypotf and macOS atan2f of the float32 aspect-scaled clip coordinates per
          // vertex, with a zero angle at the centre.
          const aspectX = Math.fround(ax);
          const aspectY = Math.fround(ay);
          for (let j = 0; j < warpRowPositions.length; j++) {
            const y = Math.fround(warpRowPositions[j]! * aspectY);
            for (let i = 0; i <= 32; i++) {
              const x = Math.fround((i / 16 - 1) * aspectX);
              warpRadii[j * 33 + i] = Math.hypot(x, y);
              warpRadii[33 * 25 + j * 33 + i] = i === 16 && j === 12 ? 0 : atan2f(y, x);
            }
          }
        }
        out.set(warpRadii, radiusOffset);
      }
      if (compositeRadii) {
        if (w !== lastWidth || h !== lastHeight) fillCompositePolar(ax, ay, compositeRadii);
        out.set(compositeRadii, compositeOffset);
      }
      lastWidth = w;
      lastHeight = h;
      u[0] = w;
      u[1] = h;
      u[2] = time;
      if (hueOffset !== undefined) fillHueCorners(time, out, hueOffset);
      if (shadeOffset !== undefined) fillDisplayShades(time, out, shadeOffset);
      u[3] = feedbackGain(f.decay!, profile);
      const f32 = Math.fround;

      // projectM uploads these frame constants after rounding once to float.
      out[33] = ax;
      out[34] = ay;
      out[35] = 1 / ax;
      out[36] = 1 / ay;
      out[37] = 0.5 + texelOffset / w;
      out[38] = 0.5 + texelOffset / h;
      // projectM's warp vertex shader evaluates the sines from these float32 uniforms.
      const t = f32(f32(time) * f32(v.fwarpanimspeed ?? 1));
      out[39] = t;
      out[40] = 1 / f32(v.fwarpscale || 1);
      out[41] = warpFactor(t, 11.68, 4, 1.413, 10);
      out[42] = warpFactor(t, 8.77, 3, 1.113, 7);
      out[43] = warpFactor(t, 10.54, 3, 1.233, 3);
      out[44] = warpFactor(t, 11.49, 4, 0.933, 5);
      const trim = zoomTrim();
      const meshAspectX = f32(ax),
        meshAspectY = f32(ay);
      for (let j = 0; j <= 24; j++)
        for (let i = 0; i <= 32; i++) {
          const x = i / 16 - 1,
            y = warpRowPositions[j]!;
          // projectM widens the completed float coordinate into the EEL register.
          p.x = f32(x * 0.5 * meshAspectX + 0.5);
          p.y = f32((historical ? -y : y) * 0.5 * meshAspectY + 0.5);
          // projectM widens its float32 mesh radius and angle into the EEL registers.
          const meshX = f32(x * meshAspectX),
            meshY = f32(y * meshAspectY),
            radius = f32(Math.hypot(meshX, meshY));
          p.rad = radius;
          // Only EEL negates the stored vertex angle in 4.1.8. The shader still sees +π on the left axis.
          const angle = atan2f(meshY, meshX);
          p.ang = historical ? angle : -angle;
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
          const at = warpVertexStart + (33 * j + i) * warpVertexStride;
          // Both powers stay in the warp vertex shader, where they determine the filter phase.
          out[at] = p.zoom * trim;
          out[at + 1] = p.zoomexp;
          out[at + 2] = p.cx;
          out[at + 3] = p.cy;
          // projectM divides by the float32 stretch in its vertex shader.
          out[at + 4] = f32(p.sx);
          out[at + 5] = f32(p.sy);
          // projectM's mesh radius is hypotf of the float32 aspect-scaled coordinates.
          out[at + 6] = radius;
          out[at + 7] = f32(p.warp) * f32(0.0035);
          out[at + 8] = p.rot;
          out[at + 9] = y;
          out[at + 10] = p.dx;
          out[at + 11] = p.dy;
        }
      geometry.draw(f, signal, w, h, out, allocatedBlur > 0);
    },
  };
  return { stages, input };
}
