import { createMilkEquations } from './equations.mjs';
import { createMilkShaders } from './shaders.mjs';

// Each instrument has one active score and one reusable Wasm arena. Like
// frame() and mesh(), outputs are borrowed until the next render/compile.
export function createMilkRuntime(wasm, reserve, catalogue, feedbackLevels = null) {
  const equations = createMilkEquations(wasm, reserve, catalogue);
  // A feedback worker receives the validated display shader's blur count.
  // Its composite already lives in the band workers, with no custom warp.
  const shaders =
    feedbackLevels === null
      ? createMilkShaders(wasm, reserve)
      : () => ({ comp: { levels: feedbackLevels } });
  const capacity = 384 * 1024;
  const left = reserve(Float32Array, 512),
    right = reserve(Float32Array, 512);
  const fft = reserve(Float64Array, 2048),
    bands = reserve(Float64Array, 12);
  const spectrum = reserve(Float32Array, 512);
  const motion = reserve(Float32Array, 9);
  const grid = reserve(Float32Array, 2 * 129 * 129);
  const uv = reserve(Float32Array, 2 * 262144);
  const image = reserve(Uint8Array, 4 * capacity);
  const scratch = reserve(Uint8Array, 4 * capacity);
  const blur = reserve(Uint8Array, 4 * capacity * 3);

  function audio(l, r, dt) {
    if (l.length !== 512 || r.length !== 512) throw Error('Expected 512 stereo samples');
    left.view.set(l);
    right.view.set(r);
    if (
      !wasm.mleko_milk_audio(
        left.ptr,
        512,
        right.ptr,
        512,
        dt,
        fft.ptr,
        fft.size,
        spectrum.ptr,
        spectrum.size,
        bands.ptr,
        bands.size
      )
    )
      throw Error('Invalid Milk audio window');
    const [bass, mid, treb, bass_att, mid_att, treb_att] = bands.view;
    return {
      left: l,
      right: r,
      spectrum: spectrum.view,
      bass,
      mid,
      treb,
      bass_att,
      mid_att,
      treb_att,
    };
  }

  return function prepare(preset, images, validateOnly = false) {
    // All lowering precedes any writes to the running instrument.
    const { warp, comp } = shaders(preset, images);
    const vm = equations(preset, validateOnly);
    if (validateOnly) return;
    const levels = Math.max(warp?.levels ?? 0, comp?.levels ?? 0);
    const limit = Math.min(capacity, warp?.maxPixels ?? Infinity);
    let width, height, size, haveMesh;
    function reset(w, h) {
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > limit)
        throw Error('Invalid feedback dimensions');
      haveMesh = false;
      width = w;
      height = h;
      size = 4 * w * h;
      image.view.fill(0, 0, size);
      blur.view.fill(0, 0, size * Math.max(1, levels));
      bands.view.fill(0);
      vm.reset();
    }
    // Audio, EEL, grid and actors share one set of registers in every backend.
    // The WebGL graph consumes this result directly, before CPU rasterisation.
    function evaluate(signals) {
      if (!size) throw Error('Initialise the Milk framebuffer before drawing');
      return vm.step({ ...signals, width, height });
    }
    function step(signals) {
      return rasterize(evaluate(signals));
    }
    function saveMesh(frame) {
      grid.view.set(frame.mesh);
      haveMesh = true;
    }
    function rasterize(frame) {
      const { vars, mesh, cols, rows } = frame;
      // ProjectM inserts vectors into the previous image before the warp.
      // Keep that mesh alive until the new frame's motion equations run.
      if (haveMesh && vars.mv_a >= 0.0001 && vars.mv_x >= 1 && vars.mv_y >= 1) {
        motion.view.set([
          vars.mv_x,
          vars.mv_y,
          vars.mv_dx,
          vars.mv_dy,
          vars.mv_l,
          vars.mv_r,
          vars.mv_g,
          vars.mv_b,
          vars.mv_a,
        ]);
        if (
          !wasm.mleko_milk_motion(
            width,
            height,
            grid.ptr,
            mesh.length,
            motion.ptr,
            9,
            image.ptr,
            size
          )
        )
          throw Error('Invalid Milk motion grid');
        if (warp?.levels) makeBlur(warp.levels);
      }
      saveMesh(frame);
      if (
        !wasm.mleko_milk_warp(
          width,
          height,
          cols,
          rows,
          grid.ptr,
          mesh.length,
          vars.decay,
          Number(vars.wrap > 0.0001),
          image.ptr,
          size,
          scratch.ptr,
          size,
          uv.ptr,
          warp ? size / 2 : 0
        )
      )
        throw Error('Invalid Milk feedback grid');
      const backdrop = warp
        ? warp.render(
            vars,
            width,
            height,
            image.view.subarray(0, size),
            blur.view.subarray(0, size * Math.max(1, levels)),
            uv.view.subarray(0, size / 2)
          )
        : scratch.view.subarray(0, size);
      return {
        ...frame,
        backdrop,
        feedback: image.view.subarray(0, size),
        textureLinear: levels > 0,
      };
    }
    function makeBlur(count) {
      // Build only the levels referenced by either program. Keep all
      // levels available for the next frame's warp.
      let from = image.ptr;
      for (let level = 0; level < count; level++) {
        const to = blur.ptr + level * size;
        if (
          !wasm.mleko_milk_blur(width, height, 1 << level, from, size, scratch.ptr, size, to, size)
        )
          throw Error('Invalid Milk blur');
        from = to;
      }
    }
    function capture(rgba) {
      if (!size || rgba.length !== size) throw Error('Expected RGBA feedback');
      image.view.set(rgba);
      makeBlur(levels);
      return {
        main: image.view.subarray(0, size),
        soft: blur.view.subarray(0, size * Math.max(1, levels)),
      };
    }
    return Object.freeze({
      warp,
      comp,
      limit,
      audio,
      reset,
      step,
      evaluate,
      saveMesh,
      rasterize,
      capture,
    });
  };
}
