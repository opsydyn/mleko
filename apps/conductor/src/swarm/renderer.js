// Populate real 3D surfaces. Reuse the stage depth buffer, feedback textures,
// material lighting and lens. Adaptive motion shares one cast with the flow pass.
function makeAssembly(gl, program, shaders, engine, model, machine, bytes, stage) {
  const u = program(shaders.assemblyVertex, shaders.assembly);
  const identity = [1,0,0,0,1,0,0,0,1];
  const surface = makeForms(bytes);
  const buffers = [],
    actors = [];
  function buffer(data, target = gl.ARRAY_BUFFER) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }
  function geometry({ vertices, indices }) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = buffer(vertices);
    const ebo = indices && buffer(indices, gl.ELEMENT_ARRAY_BUFFER);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, ebo, count: indices ? indices.length : vertices.length / 8 };
  }
  function target(id) {
    if (!buffers[id]) {
      const f = surface(id);
      buffers[id] = { ...geometry(f), placements: buffer(f.anchors), area: f.area };
    }
    return buffers[id];
  }
  function anchors(b, index) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.placements);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(index + i);
      gl.vertexAttribPointer(index + i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(index + i, 1);
    }
  }
  const intRGB = (hex) =>
    [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.1));
  const leading = { vao: machine, count: model.indices.length };
  function colour(form) {
    const c = intRGB(form.ink);
    return [
      c,
      c[0] > 0.7 ? (c[1] > 0.41 ? [0.019, 0.48, 1] : [0.4, 0.048, 1]) : [0.96, 0.037, 0.295],
    ];
  }
  const custom = new Map(),
    tile = 256;
  let portrait, billboard, choreography, cast;
  let depthEmpty = false;
  const empty = stage.texture(1, 1);
  let dissolve, saved;
  function prepare(forms, timeline) {
    if (saved) gl.deleteTexture(saved.texture);
    saved = null;
    cast = forms;
    // Drop resources owned by the previous score on a live edit.
    const active = new Set(forms.map((f) => f.model));
    for (const [def, { g, tex }] of custom) {
      if (active.has(def)) continue;
      gl.deleteTexture(tex);
      gl.deleteVertexArray(g.vao);
      gl.deleteBuffer(g.vbo);
      gl.deleteBuffer(g.ebo);
      custom.delete(def);
    }
    if (!portrait && (timeline || forms.some((f) => f.model && !f.solo))) {
      portrait = stage.target(true, tile, tile);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    for (const f of forms) {
      if (!f.solo) target(f.shape);
      if (!f.model) {
        if (!actors[f.actor]) actors[f.actor] = geometry(makeMember(f.actor));
        continue;
      }
      if (!f.solo && !billboard) {
        const vertices = new Float32Array([
          -0.5, -0.5, 0, 0, 0, 1, 0, 0, 0.5, -0.5, 0, 0, 0, 1, 0, 0, -0.5, 0.5, 0, 0, 0, 1, 0,
          0, 0.5, 0.5, 0, 0, 0, 1, 0, 0,
        ]);
        billboard = geometry({ vertices, indices: new Uint32Array([0, 1, 2, 2, 1, 3]) });
      }
      if (custom.has(f.model)) continue;
      const mesh = makeEntityMesh(f.model);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, mesh.parts);
      for (const filter of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
      custom.set(f.model, { mesh, tex, g: geometry(mesh) });
    }
    if (timeline && !choreography)
      choreography = makeChoreography(gl, program, shaders, engine, model, colour);
    choreography?.prepare(timeline ? forms : [], custom);
  }
  function draw(
    layout,
    time,
    audio,
    aspect,
    origin,
    bass,
    stageFB,
    width,
    height,
    layerScale = 1
  ) {
    if (layout.replay) {
      // Render two complete poses, each with its own depth test, only during
      // a dissolve. Don't keep frames from past playback or reuse their depth.
      const { present, memory, past, previewZoom } = layout.replay;
      const { sourceTime, sourceBeat, weight } = layout.recall;
      const scale = pass => previewZoom == null ? layerScale :
        previewZoom * 0.94 / (1 + (pass.ensemble?.[0].flight ?? pass.flight) * 0.27);
      let live;
      if (present) {
        live = draw(present,time,audio,aspect,origin,bass,stageFB,width,height,scale(present));
        gl.activeTexture(gl.TEXTURE0);
        if (!saved || saved.width !== width || saved.height !== height) {
          if (saved) gl.deleteTexture(saved.texture);
          saved = { texture: stage.texture(width,height), width, height };
        }
        gl.bindTexture(gl.TEXTURE_2D, saved.texture);
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,width,height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
      const recalled = draw(memory,sourceTime,
        [sourceBeat,past.kick ?? audio[1],past.air ?? audio[2],audio[3]],
        aspect,origin,past.bass ?? bass,stageFB,width,height,scale(memory));
      if (!present) return recalled;
      dissolve ??= program(
        `#version 300 es
        void main() {
          vec2 pos = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
          gl_Position = vec4(pos, 0., 1.);
        }`,
        `#version 300 es
        precision highp float;
        uniform sampler2D present;
        out vec4 colour;
        void main() { colour = texelFetch(present, ivec2(gl_FragCoord.xy), 0); }`
      );
      gl.bindVertexArray(null);
      gl.useProgram(dissolve.p);
      stage.use(0,dissolve.present,saved.texture);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendColor(0,0,0,weight);
      gl.blendFunc(gl.ONE_MINUS_CONSTANT_ALPHA,gl.CONSTANT_ALPHA);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      return live.map((c,i) => c.map((v,j) => v + (recalled[i][j]-v)*weight));
    }
    if (layout.ensemble) {
      // Draw the same cast at independent clock poses into one depth buffer.
      // Keep the field palette tied to the lead for a stable Milk backdrop.
      let clear = true, palette;
      for (const layer of layout.ensemble) {
        const ink = draw(layer,time,audio,aspect,origin,bass,stageFB,width,height,layerScale);
        clear &&= depthEmpty;
        palette ??= ink;
      }
      depthEmpty = clear;
      return palette;
    }
    const position = layout.placement;
    const dx = position?.x ?? 0, dy = position?.y ?? 0;
    // In portrait, put the long axis along the height of the canvas.
    const offset = aspect >= 1 ? [dx,dy] : [-dy,dx];
    if (position) layerScale *= position.size;
    if (layout.variationSize) layerScale *= layout.variationSize;
    depthEmpty = false;
    const { source, target: to, phase, flight } = layout;
    const aId = source.shape ?? to.shape,
      bId = to.shape ?? source.shape;
    const start = buffers[aId],
      end = buffers[bId];
    gl.useProgram(u.p);
    gl.uniformMatrix3fv(u.variationRotation,false,layout.variation?.rotation ?? identity);
    gl.uniformMatrix3fv(u.variationColour,false,layout.variation?.colour ?? identity);
    gl.uniform4fv(u.audio, audio);
    gl.uniform4f(u.timing, time, origin, layout.cue ? 0 : phase, layout.cue ? 0 : flight);
    gl.uniform1f(u.opacity, 1);
    gl.uniform1f(u.layerScale, layerScale);
    gl.uniform2fv(u.voiceOffset, offset);
    gl.uniform2f(u.mist, 0, 0);
    gl.uniform4f(u.scene, aId ?? 1, bId ?? 1, aspect, 3.52 * Math.min(1, aspect / 0.99));
    stage.use(6, u.joints, empty);
    stage.use(7, u.miniature, empty);
    // Only the most recently uploaded custom pose is safe to share. Forms
    // can reference the same mesh with different colours and parameters.
    let posedForm, poseRows;
    function paint(form, incoming, body, miniature = false) {
      if (body && form.solo) return;
      const pop = form.count,
        opposite = incoming ? source : to;
      const other = opposite.solo ? 0 : opposite.count;
      const mesh = incoming ? end : start;
      const [ink, edge] = colour(form);
      gl.uniform3fv(u.ink, ink);
      gl.uniform3fv(u.edge, edge);
      const gap = form.solo
        ? 0
        : Math.sqrt(mesh.area / pop) * [1.35, 1.35, 1.36, 1.55][form.actor];
      gl.uniform4f(u.recipe, form.actor, form.motion, form.shape ?? 1, gap);
      if (body) {
        gl.bindVertexArray(mesh.vao);
        gl.uniform4f(u.group, 0, incoming, pop, other);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        return;
      }
      const actor = custom.get(form.model);
      const [beat, kick, air, touch] = audio;
      if (actor) {
        const pose = actor.mesh.pose(
          { ...layout.cue?.controls, beat, time, bass, kick, air, touch, pan: origin, flight },
          ink
        );
        posedForm = form;
        poseRows = pose;
        stage.use(6, u.joints, actor.tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, actor.mesh.parts, gl.RGBA, gl.FLOAT, pose);
      } else if (form.actor === 0) {
        gl.uniformMatrix4fv(
          u.bones,
          false,
          model.skeleton(engine.dance(beat, form.motion, kick, air, touch))
        );
      }
      const detailed = actor?.g ?? (form.actor === 0 ? leading : actors[form.actor]);
      function single(role) {
        gl.bindVertexArray(detailed.vao);
        gl.uniform4f(u.group, role, incoming, pop, other);
        gl.drawElements(gl.TRIANGLES, detailed.count, gl.UNSIGNED_INT, 0);
      }
      if (form.solo && !miniature) return single(3);
      if (actor || miniature) {
        // Share one animated render among distant instances. Keep the four
        // close passes fully articulated, independent of population size.
        stage.use(7, u.miniature, empty);
        gl.bindFramebuffer(gl.FRAMEBUFFER, portrait.fb);
        gl.viewport(0, 0, tile, tile);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        single(4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, stageFB);
        gl.viewport(0, 0, width, height);
        if (miniature) return;
        stage.use(7, u.miniature, portrait.color);
      }
      for (let role = 1; role <= 2; role++) {
        const g = role === 2 ? detailed : actor ? billboard : actors[form.actor];
        gl.bindVertexArray(g.vao);
        anchors(start, 3);
        anchors(end, 5);
        gl.uniform4f(u.group, role, incoming, pop, other);
        gl.drawElementsInstanced(
          gl.TRIANGLES,
          g.count,
          gl.UNSIGNED_INT,
          0,
          role === 1 ? pop - 4 : 4
        );
        // The close-up mesh also serves Dance mode. Remove per-instance
        // attributes before it returns to the ordinary figure shader.
        if (g === detailed)
          for (let i = 3; i < 7; i++) {
            gl.vertexAttribDivisor(i, 0);
            gl.disableVertexAttribArray(i);
          }
      }
    }
    if (layout.cue) {
      const cue = layout.cue;
      const [beat, kick, air, touch] = audio;
      const signals = {
        ...cue.controls,
        beat,
        kick,
        air,
        touch,
        time,
        bass,
        pan: origin,
        flight,
      };
      if (flight > 0) paint(cue.member, 0, false, true);
      // The physical mesh gives way to its own sampled surface at either end.
      const clear = Math.max(
        0,
        1 - Math.max(cue.arc * 1.23, flight * 1.76, cue.abstract * 1.18)
      );
      const opacity = clear * clear * (3 - 2 * clear);
      // With neither a solid mesh nor a sprite in flight, every member
      // is drawn additively with depth testing disabled. The depth buffer
      // is still clear, so every contact sample would yield the same value.
      depthEmpty = opacity === 0 && flight === 0;
      if (opacity > 0) {
        gl.uniform1f(u.opacity, opacity);
        gl.uniform2f(u.mist, cue.abstract, cue.arc * cue.twist);
        // The arc hides the solid when no actor has a clear majority. Only
        // draw the endpoint mesh as it emerges from its own particle cloud.
        const body = layout.weights
          ? cast[layout.weights.findIndex((weight) => weight > 0.5)]
          : phase < 0.5
            ? source
            : to;
        if (body) paint(body, 0, false);
      }
      if (opacity < 1)
        choreography.draw(
          layout,
          signals,
          width,
          height,
          flight > 0 ? portrait.color : empty,
          layerScale,
          posedForm,
          poseRows,
          offset
        );
      if (layout.weights) {
        const ink = [
          [0, 0, 0],
          [0, 0, 0],
        ];
        function add(form, weight) {
          if (!weight) return;
          colour(form).forEach((c, i) => c.forEach((v, j) => (ink[i][j] += v * weight)));
        }
        layout.weights.forEach((weight, i) => add(cast[i], weight * (1 - flight)));
        if (flight) add(cue.member, flight);
        return ink;
      }
      const a = colour(source),
        b = colour(to),
        c = cue.member ? colour(cue.member) : a;
      return a.map((v, i) =>
        v.map((x, j) => (x + (b[i][j] - x) * phase) * (1 - flight) + c[i][j] * flight)
      );
    }
    if (flight < 0.54) paint(phase < 0.5 ? source : to, phase < 0.5 ? 0 : 1, true);
    if (phase < 0.66) paint(source, 0, false);
    if (phase > 0.28) paint(to, 1, false);
    const a = colour(source),
      b = colour(to);
    const q = Math.max(0, Math.min(1, (phase - 0.26) / 0.48));
    return a.map((v, i) => v.map((x, j) => x + (b[i][j] - x) * q));
  }
  return { prepare, draw, depthEmpty: () => depthEmpty };
}
