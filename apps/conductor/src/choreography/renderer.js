// Morph and swarm passes share the same 3D surface addresses. The expensive
// part, correspondence, runs once per actor on Apply, never on a beat.
function makeChoreography(gl, program, shaders, engine, model, colour) {
  // The 1,792 short curves share a static segment index buffer. Consecutive
  // segments reuse the previous tip and no segment crosses a trail boundary.
  // All 23,296 vertices fit below the 16-bit restart index.
  const identity = [1,0,0,0,1,0,0,0,1];
  const trailCount = 1792;
  const steps = 12;
  const indexCount = trailCount * steps * 2;
  const indices = new Uint16Array(indexCount);
  for (let i = 0, at = 0; i < trailCount; i++) {
    for (let j = 0; j < steps; j++) {
      const start = i * (steps + 1) + j;
      indices[at++] = start;
      indices[at++] = start + 1;
    }
  }
  const trails = gl.createVertexArray();
  gl.bindVertexArray(trails);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // Link one program per primitive type. A constant pass lets the driver
  // discard the mesh fetches in the sheet pass, the sprite sampler in the
  // line passes and all unused vertex and fragment work in each variant.
  const samplers = ['points', 'joints', 'members'];
  const variants = [0, 1, 2, 3].map((pass) => {
    const specialise = (source) =>
      source.replace(
        '\n',
        '\n#define FLOW_PASS ' + pass + '\n#define TRAIL_STEPS ' + steps + '\n'
      );
    const u = program(specialise(shaders.flowVertex), specialise(shaders.flow));
    gl.useProgram(u.p);
    samplers.forEach((name, slot) => {
      if (u[name]) gl.uniform1i(u[name], slot);
    });
    return u;
  });
  const sprites = new Map();
  const width = 256,
    height = 192,
    particles = width * height;
  const T = gl.TEXTURE_2D;
  function floats(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(T, tex);
    gl.texStorage2D(T, 1, gl.RGBA32F, w, h);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }
  // Convert the supplied actors' existing animation to the same four-texel
  // affine rows as a score-defined mesh. No topology-specific morph pairs.
  function rig(form, entry, signals) {
    const { beat, kick, air, touch } = signals;
    const ink = colour(form)[0];
    if (form.model) return entry.mesh.pose(signals, ink);
    const rows = entry.rows;
    if (form.actor === 0) {
      const bones = model.skeleton(engine.dance(beat, form.motion, kick, air, touch));
      for (let j = 0; j < rows.length; j += 16) {
        for (let k = 0; k < 3; k++) {
          for (let l = 0; l < 3; l++) rows[j + 4 * k + l] = 0.53 * bones[j + 4 * k + l];
          rows[j + 4 * k + 3] = 0.53 * (bones[j + 12 + k] - (k === 1 ? 1.62 : 0));
        }
        rows.set(ink, j + 12);
      }
    } else {
      const wing = form.actor === 1,
        d = wing ? 1 : 1.72;
      for (let j = 0; j < rows.length; j += 16) {
        const angle = wing
          ? (0.4 + 0.55 * Math.sin(2 * Math.PI * form.motion * beat) + 0.14 * kick) *
            (j / 16 - 1)
          : beat * form.motion;
        const c = d * Math.cos(angle),
          s = d * Math.sin(angle);
        rows.set([c, 0, s, 0, 0, d, 0, 0, -s, 0, c, 0, ...ink, 0], j);
      }
    }
    return rows;
  }
  // One pair of atlases fits even WebGL 2's minimum 2048px texture limit.
  // A layer holds point and joint row offsets, current weight and trail weight.
  const layers = new Float32Array(4 * 8);
  let prepared, points, joints;
  function prepare(forms, custom) {
    if (forms === prepared) return;
    if (points) gl.deleteTexture(points);
    if (joints) gl.deleteTexture(joints);
    points = joints = null;
    sprites.clear();
    prepared = forms;
    if (!forms.length) return;
    points = floats(width, height * forms.length);
    let jointRow = 0;
    for (const [i, f] of forms.entries()) {
      const mesh = f.model
        ? custom.get(f.model).mesh
        : f.actor === 0
          ? model
          : makeMember(f.actor);
      const n = f.model ? mesh.parts : [19, 3, 1][f.actor];
      const entry = { mesh, rows: new Float32Array(16 * n), pointRow: height * i, jointRow };
      const base = rig(f, entry, { beat: 0, time: 0, kick: 0, air: 0, touch: 0 });
      const cloud = sampleSurface(mesh, base, f.actor, particles);
      gl.texSubImage2D(T, 0, 0, entry.pointRow, width, height, gl.RGBA, gl.FLOAT, cloud);
      sprites.set(f, entry);
      jointRow += n;
    }
    joints = floats(4, jointRow);
  }
  function draw(layout, signals, w, h, thumbnail, layerScale, posedForm, poseRows, offset) {
    const { source, target, cue, phase, flight } = layout;
    const { time, beat, kick, air, touch, bass, pan } = signals;
    const { abstract, arc, count, twist, spread, folds } = cue;
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(T, joints);
    function upload(form, rows) {
      gl.texSubImage2D(
        T,
        0,
        0,
        sprites.get(form).jointRow,
        4,
        rows.length / 16,
        gl.RGBA,
        gl.FLOAT,
        rows
      );
    }
    // A shared mesh reuses its row buffer. Copy the already posed rig first,
    // before posing another actor based on the same entity definition.
    if (posedForm) upload(posedForm, poseRows);
    let active = 0;
    function include(form, weight, tail) {
      if (!weight && !tail) return;
      const entry = sprites.get(form);
      if (form !== posedForm) upload(form, rig(form, entry, signals));
      const at = active++ * 4;
      layers[at] = entry.pointRow;
      layers[at + 1] = entry.jointRow;
      layers[at + 2] = weight;
      layers[at + 3] = tail;
    }
    if (layout.weights) {
      // Stable cast order even when the new destination precedes both sources.
      for (let i = 0; i < prepared.length; ++i)
        include(prepared[i], layout.weights[i], layout.tailWeights[i]);
    } else {
      include(source, 1 - phase, 1);
      include(target, phase, 0);
    }
    [points, joints, thumbnail].forEach((texture, slot) => {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(T, texture);
    });
    function usePass(pass) {
      const u = variants[pass];
      gl.useProgram(u.p);
      gl.uniformMatrix3fv(u.variationRotation,false,layout.variation?.rotation ?? identity);
      gl.uniformMatrix3fv(u.variationColour,false,layout.variation?.colour ?? identity);
      gl.uniform4f(u.clock, time, beat, w / h, Math.min(w, h));
      gl.uniform4f(u.music, kick, air, touch, bass);
      gl.uniform4f(u.travel, phase, arc, flight, abstract);
      if (u.layers) {
        gl.uniform4fv(u.layers, layers);
        gl.uniform1i(u.activeCount, active);
      }
      if (u.adaptive) gl.uniform1i(u.adaptive, layout.weights ? 1 : 0);
      if (u.smoothArc) gl.uniform1i(u.smoothArc, cue.smoothArc ? 1 : 0);
      gl.uniform4f(u.design, count, spread, twist, folds);
      if (u.pan) gl.uniform1f(u.pan, pan);
      gl.uniform1f(u.layerScale, layerScale);
      gl.uniform2fv(u.voiceOffset,offset);
      if (u.direction) gl.uniform1f(u.direction, cue.kind === 'reassemble' ? -1 : 1);
      if (u.total) gl.uniform1f(u.total, particles);
    }
    // The scene stores square roots of linear light. Draw the translucent
    // veils additively, then the small bodies with their own depth.
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (abstract > 0.001 || arc > 0.001 || flight > 0.001) {
      usePass(0);
      gl.drawArrays(gl.POINTS, 0, particles);
    }
    if (abstract > 0.015 || arc > 0.01 || (flight > 0.01 && flight < 0.99)) {
      usePass(1);
      gl.drawArraysInstanced(gl.LINE_STRIP, 0, 321, 176);
    }
    if (arc > 0.01 || (flight > 0.01 && flight < 0.99)) {
      usePass(3);
      gl.bindVertexArray(trails);
      gl.drawElements(gl.LINES, indexCount, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    }
    if (flight > 0.001) {
      gl.enable(gl.DEPTH_TEST);
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA
      );
      usePass(2);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
  return { prepare, draw };
}
