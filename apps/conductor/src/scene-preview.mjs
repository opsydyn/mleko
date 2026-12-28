// An independent camera on a checked draft. Sampling and posing use Stage's
// cue evaluator, joint transforms, surface correspondence and shader passes.
// No playback, seek, audio access, stage camera or feedback history.
export function createScenePreview(
  canvas,
  { engine, readEntityScore, arrangeSections, makeAssembly, makeMachine, shaders },
  invalidate = () => {},
  onPick = () => {}
) {
  const paints = {
    ice: '#7adffc',
    rose: '#ff659c',
    lime: '#c3ee69',
    cream: '#faedda',
    orange: '#ff5500',
    gold: '#ffc448',
  };
  let soloCache;
  function uncast(text, entity) {
    if (!text || !entity) throw Error('Select a declared Entity to preview.');
    if (soloCache?.text === text) return soloCache.form;
    const parsed = readEntityScore(text);
    if (parsed.message) throw Error(parsed.message);
    const model = parsed.sequence[0]?.model;
    const fields = Object.fromEntries(entity.fields.map((f) => [f.key, f.value]));
    const actor = model ? 3 : ['robot', 'butterfly', 'prism'].indexOf(entity.type);
    if (actor < 0 || !Object.hasOwn(paints, fields.ink)) throw Error('Unknown preview actor.');
    const motion =
      actor === 0
        ? ['lock', 'wave', 'stomp', 'reach'].indexOf(fields.move)
        : Number(actor === 1 ? fields.flutter : actor === 2 ? fields.spin : 0);
    const form = {
      solo: true,
      shape: null,
      actor,
      model,
      motion,
      count: 1,
      ink: paints[fields.ink],
    };
    soloCache = { text, form };
    return form;
  }

  // A single-section audition inherits the declared initial actor. An
  // arranged event trace can instead enter on the preceding section's pose.
  function reaction(timeline, section, bpm) {
    if (!timeline?.reactions) return timeline;
    const phrase = timeline.reactions[section];
    if (!phrase) throw Error('Select a section to preview.');
    const duration = (phrase.length * 60) / bpm;
    return arrangeSections(timeline, {
      duration,
      events: [{ kind: section, time: 0, end: duration, confidence: 1, bpm }],
    });
  }

  function sample({
    plan,
    actor,
    solo,
    entity,
    names = [],
    section,
    adaptive = false,
    track,
    beat = 0,
    bpm = 120,
    time = (beat * 60) / bpm,
    signals = {},
  }) {
    if (!Number.isFinite(beat) || beat < 0 || beat > 1e7 || !Number.isFinite(time) || time < 0)
      throw Error('Invalid preview time.');
    // Standalone audition uses a deterministic beat envelope. Supplied
    // measurements may drive geometry while the transport stays untouched.
    const state = {
      kick: Math.exp(-7 * (beat % 1)),
      air: 0.31 + 0.21 * Math.sin(beat * 2.44),
      bass: 0.36 + 0.24 * Math.sin(beat * 1.31),
      touch: 0,
      pan: 0,
      ...signals,
      beat,
      time,
    };
    const forms = plan?.swarm?.forms;
    const name = (f) => names[forms?.indexOf(f)] ?? f?.model?.name;
    let layout;
    if (actor) {
      const current = forms?.[names.indexOf(actor)] ?? uncast(solo, entity);
      layout = {
        source: current,
        target: current,
        phase: 0,
        flight: 0,
        cue: {
          kind: 'solo',
          controls: { energy: state.bass },
          count: 0,
          abstract: 0,
          arc: 0,
          folds: 5,
          twist: 0,
          spread: 1,
        },
      };
    } else if (adaptive) {
      layout = engine.motionAt(time, plan, state);
    } else {
      const program = track ?? reaction(plan?.swarm?.timeline, section, bpm);
      layout = engine.previewCue(plan, program, beat, state);
    }
    const { source, target, cue, flight, phase } = layout;
    const weights =
      layout.weights &&
      Object.fromEntries(layout.weights.map((w, i) => [plan.motionActors[i], w]));
    const body =
      flight > 0.5
        ? cue.member
        : layout.weights
          ? forms[layout.weights.indexOf(Math.max(...layout.weights))]
          : phase < 0.5
            ? source
            : target;
    return {
      layout,
      recall: layout.recall,
      voices: layout.ensemble?.map(({placement,voice,weights,cue})=>({
        voice, placement, weights, kind:cue.kind
      })),
      state,
      kind: cue.kind,
      ...(weights
        ? {
            weights,
            velocity: Object.fromEntries(
              layout.velocity.map((v, i) => [plan.motionActors[i], v])
            ),
            momentum: cue.momentum,
            twistVelocity: cue.twistVelocity,
            arcVelocity: cue.arcVelocity,
          }
        : {}),
      phase,
      flight,
      count: cue.count,
      abstract: cue.abstract,
      parts: body?.model?.parts ?? 1,
      from: actor || name(source),
      to: actor || name(target),
      member: cue.member ? name(cue.member) : null,
    };
  }

  // The mesh builder expands each repeat, but the inspector edits one
  // declaration. Recover that declaration's pre-order index, collapsing
  // each use() into a single selectable instance. Synthetic parameter
  // assignments at the top of a bound model have no row in the tree.
  const mappings = new WeakMap();
  function partMap(model) {
    if (mappings.has(model)) return mappings.get(model);
    const ordinals = new Map(),
      leaves = [];
    function visit(nodes, path = [], nested = false) {
      for (const n of nodes) {
        if (!nested && !ordinals.has(n)) ordinals.set(n, ordinals.size);
        const here = nested ? path : [...path, ordinals.get(n)];
        if (n.body) {
          for (let i = 0; i < (n.count ?? 1); i++)
            visit(n.body, here, nested || n.kind === 'use');
        } else if (n.kind !== 'let') leaves.push(here);
      }
    }
    visit(model.body.slice(model.params.size));
    mappings.set(model, leaves);
    return leaves;
  }

  // Camera rotation is applied in view space, after both mesh and sampled
  // point deformation. It never writes a transform to the score.
  let yaw = -0.28,
    pitch = -0.15,
    zoom = 1,
    pointer,
    origin,
    device;
  function reset() {
    yaw = -0.28;
    pitch = -0.15;
    zoom = 1;
    invalidate();
  }
  function camera() {
    const x = Math.cos(pitch),
      y = Math.sin(pitch),
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    return [c, y * s, -x * s, 0, x, y, s, -y * c, x * c];
  }
  const listeners = new AbortController();
  const on = (name, fn) =>
    canvas?.addEventListener(name, fn, { signal: listeners.signal, passive: false });
  on('pointerdown', (e) => {
    if (e.button !== 0 || pointer) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = e;
    origin = e;
  });
  on('pointermove', (e) => {
    if (pointer?.pointerId !== e.pointerId) return;
    if (origin && Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) < 4)
      return;
    origin = null;
    yaw += (e.clientX - pointer.clientX) * 0.009;
    pitch += (e.clientY - pointer.clientY) * 0.009;
    pointer = e;
    invalidate();
  });
  on('pointerup', (e) => {
    if (pointer?.pointerId !== e.pointerId) return;
    if (origin && Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) < 4)
      device?.pick(e.clientX, e.clientY);
    pointer = null;
  });
  on('lostpointercapture', () => {
    pointer = null;
  });
  on('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    zoom = Math.max(
      0.15,
      Math.min(5, zoom * Math.exp(-0.0016 * e.deltaY * (e.deltaMode === 1 ? 16 : 1)))
    );
    invalidate();
  });
  on('dblclick', reset);
  on('webglcontextlost', (e) => {
    e.preventDefault();
    device = null;
  });
  on('webglcontextrestored', () => invalidate());
  const observer =
    canvas &&
    new ResizeObserver(() => {
      if (canvas.clientWidth && canvas.clientHeight) invalidate();
    });
  observer?.observe(canvas);

  function gpu() {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: true,
    });
    if (!gl || gl.isContextLost()) throw Error('Enable WebGL 2 for the 3D preview.');
    const T = gl.TEXTURE_2D,
      F = gl.FRAMEBUFFER;
    const views = [];
    gl.disable(gl.DITHER);
    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [kind, text] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const s = gl.createShader(kind);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      const u = { p };
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const key = gl.getActiveUniform(p, i).name;
        u[key.replace('[0]', '')] = gl.getUniformLocation(p, key);
      }
      if (u.viewRotation) views.push(u);
      return u;
    }
    function use(slot, loc, id) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(T, id);
      gl.uniform1i(loc, slot);
    }
    function texture(w, h) {
      const id = gl.createTexture();
      gl.bindTexture(T, id);
      gl.texImage2D(T, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return id;
    }
    function target(depth, w, h) {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(F, fb);
      const color = texture(w, h);
      gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, color, 0);
      const z = depth && gl.createRenderbuffer();
      if (z) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, z);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(F, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      }
      if (gl.checkFramebufferStatus(F) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Preview buffer unavailable.');
      return { fb, color, z, w, h };
    }
    const model = makeMachine();
    const machine = gl.createVertexArray();
    gl.bindVertexArray(machine);
    for (const [kind, data] of [
      [gl.ARRAY_BUFFER, model.vertices],
      [gl.ELEMENT_ARRAY_BUFFER, model.indices],
    ]) {
      gl.bindBuffer(kind, gl.createBuffer());
      gl.bufferData(kind, data, gl.STATIC_DRAW);
    }
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
    }
    gl.bindVertexArray(null);

    // Extend Stage GLSL with the camera and a part-selection buffer. Leave the
    // miniature pass alone, as each copy is oriented by its own carrier.
    function rotate(code, anchor, body) {
      if (!code.includes(anchor)) throw Error('Missing Stage projection.');
      return code
        .replace('void main(){', 'uniform mat3 viewRotation;\nvoid main(){')
        .replace(anchor, body + '\n' + anchor);
    }
    const programs = {
      ...shaders,
      // During solo inspection the same depth-tested fragments write both
      // their material and a part ID. Stage shading itself stays untouched.
      assemblyVertex: rotate(
        shaders.assemblyVertex,
        'p*=show;',
        'p=viewRotation*p; n=viewRotation*n;'
      ).replace(
        'void main(){',
        'flat out highp int partId; void main(){ partId=clamp(int(aux.y),0,255);'
      ),
      assembly: shaders.assembly
        .replace(
          'out vec4 colour;',
          `layout(location=0) out vec4 colour;
          layout(location=1) out vec4 partMask;
          flat in highp int partId;
          uniform vec4 selection[64];`
        )
        .replace(
          'void main(){',
          `void main(){
          partMask=vec4(float(partId)/255.,selection[partId/4][partId%4],0.,1.);`
        ),
      // Transform swarm centres before drawing their camera-facing quads.
      flowVertex: rotate(
        shaders.flowVertex,
        'float depth=max(.72,4.92-p.z);',
        'if(pass!=2)p=viewRotation*p;'
      ).replace('vec2 quad=uv-.5;', 'p=viewRotation*p; vec2 quad=uv-.5;'),
    };
    const assembly = makeAssembly(
      gl,
      program,
      programs,
      engine,
      model,
      machine,
      new Uint8Array(),
      {
        target,
        texture,
        use,
      }
    );

    // Bloom is local to this frame, so seeking to any beat has no history.
    // The dot field and graticule stay screen-aligned while the object orbits.
    const lens = program(
      `#version 300 es
      out vec2 uv;
      void main(){
        uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
        gl_Position=vec4(uv*2.-1.,0.,1.);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 uv;
      uniform sampler2D image, parts;
      uniform bool inspect;
      uniform vec2 size;
      uniform float ratio;
      out vec4 colour;
      float grid(vec2 p){
        vec2 d=abs(mod(p+10.,20.)-10.);
        return 1.-smoothstep(.15,1.08,length(d));
      }
      vec3 film(vec3 v){return clamp(v*(2.51*v+.03)/(v*(2.43*v+.59)+.14),0.,1.);}
      void main(){
        vec2 xy=(uv-.5)*size/ratio;
        vec2 p=xy*ratio/min(size.x,size.y);
        float r=length(p);
        vec3 base=vec3(.023,.037,.081)+vec3(.039,.039,.110)*exp(-6.*r*r);
        float glow=exp(-19.*pow(abs(r-.28),2.));
        base+=glow*mix(vec3(.006,.024,.044),vec3(.036,.008,.036),smoothstep(-.4,.4,p.x));
        base+=grid(xy)*(.10+.07*glow)*vec3(.74,.82,1.);
        float distanceFromArc=abs((r-.431)*min(size.x,size.y)/ratio);
        float angle=atan(p.y,p.x+1e-8);
        float tick=pow(max(0.,cos(96.*angle)),4.);
        float width=2.+4.*step(.985,cos(angle*16.));
        float marks=.06*(1.-smoothstep(.0,1.05,distanceFromArc));
        marks+=tick*.145*(1.-smoothstep(width-.5,width+.5,distanceFromArc));
        base+=marks*vec3(.73,.88,1.);
        vec4 surface=texture(image,uv);
        vec3 face=surface.rgb;
        base*=1.-surface.a;
        vec3 nearGlow=textureLod(image,uv,2.1).rgb;
        vec3 halo=textureLod(image,uv,4.15).rgb;
        vec3 mist=textureLod(image,uv,5.75).rgb;
        vec3 light=5.*face*face+.83*nearGlow*nearGlow+.30*halo*halo;
        vec3 bloom=.31*nearGlow+.25*halo+.24*mist;
        vec3 ink=pow(film(light),vec3(.4545));
        vec3 rgb=ink+(1.-ink)*(base+bloom);
        if(inspect){
          // A contour outside the selected surface keeps its authored
          // finish and colour visible, even on very small repeated parts.
          vec2 d=1.6*ratio/size;
          float edge=max(max(texture(parts,uv+vec2(d.x,0.)).g,texture(parts,uv-vec2(d.x,0.)).g),
                         max(texture(parts,uv+vec2(0.,d.y)).g,texture(parts,uv-vec2(0.,d.y)).g));
          rgb=mix(rgb,vec3(1.,.80,.43),.86*edge*(1.-texture(parts,uv).g));
        }
        colour=vec4(rgb,1.);
      }`
    );

    let scene, prepared, ids;
    const mask = new Float32Array(256);
    function pick(x, y) {
      if (!scene || !ids || gl.isContextLost()) return;
      const rect = canvas.getBoundingClientRect();
      const cx = ((x - rect.left) * scene.w) / rect.width;
      const cy = ((rect.bottom - y) * scene.h) / rect.height;
      // Use a small hit radius for a subpixel link or gem. The nearest
      // pixel wins, with occlusion already resolved by the depth buffer.
      const r = (4 * scene.w) / rect.width;
      const x0 = Math.max(0, Math.floor(cx - r)),
        y0 = Math.max(0, Math.floor(cy - r));
      const w = Math.min(scene.w, Math.ceil(cx + r)) - x0;
      const h = Math.min(scene.h, Math.ceil(cy + r)) - y0;
      if (w <= 0 || h <= 0) return;
      const pixels = new Uint8Array(4 * w * h);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.fb);
      gl.readBuffer(gl.COLOR_ATTACHMENT1);
      gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      let nearest = r,
        index = -1;
      for (let i = 0; i < w * h; i++) {
        if (!pixels[i * 4 + 3]) continue;
        const distance = Math.hypot(
          x0 + (i % w) + 0.5 - cx,
          y0 + Math.floor(i / w) + 0.5 - cy
        );
        if (distance < nearest) {
          nearest = distance;
          index = ids[pixels[i * 4]]?.at(-1) ?? -1;
        }
      }
      onPick(index);
    }
    function draw(frame, forms, timeline, selected) {
      const { state, layout } = frame;
      if (prepared !== forms) {
        assembly.prepare(forms, timeline);
        prepared = forms;
      }
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(devicePixelRatio, 2, 1600 / Math.max(w, h));
      const W = Math.max(1, Math.round(w * ratio)),
        H = Math.max(1, Math.round(h * ratio));
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      // Supersample thin geometry and subpixel filaments, with a fixed cap.
      const scale = Math.min(1.5, 1700 / Math.max(W, H));
      const width = Math.round(W * scale),
        height = Math.round(H * scale);
      if (!scene || scene.w !== width || scene.h !== height) {
        if (scene) {
          gl.deleteTexture(scene.color);
          gl.deleteTexture(scene.parts);
          gl.deleteFramebuffer(scene.fb);
          gl.deleteRenderbuffer(scene.z);
        }
        scene = target(true, width, height);
        scene.parts = texture(width, height);
        gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT1, T, scene.parts, 0);
      }
      ids = !timeline && layout.source.model ? partMap(layout.source.model) : null;
      mask.fill(0);
      if (ids && selected >= 0)
        ids.forEach((path, index) => {
          mask[index] = +path.includes(selected);
        });
      const matrix = camera();
      for (const u of views) {
        gl.useProgram(u.p);
        gl.uniformMatrix3fv(u.viewRotation, false, matrix);
        if (u.selection) gl.uniform4fv(u.selection, mask);
      }
      gl.viewport(0, 0, width, height);
      gl.bindFramebuffer(F, scene.fb);
      gl.drawBuffers(
        ids ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0]
      );
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      const { time, beat, kick, air, touch, bass, pan } = state;
      const fit = timeline ? 0.94 / (1 + (layout.ensemble?.[0].flight ?? layout.flight) * 0.27) : 1.04;
      if (layout.replay) layout.replay.previewZoom = zoom;
      assembly.draw(
        layout,
        time,
        [beat, kick, air, touch],
        width / height,
        pan,
        bass,
        scene.fb,
        width,
        height,
        fit * zoom
      );
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(F, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(lens.p);
      gl.uniform2f(lens.size, W, H);
      gl.uniform1f(lens.ratio, ratio);
      use(1, lens.parts, scene.parts);
      gl.uniform1i(lens.inspect, ids && selected >= 0 ? 1 : 0);
      use(0, lens.image, scene.color);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(T);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { draw, pick, destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext() };
  }
  const singles = new WeakMap();
  function draw(input) {
    const frame = sample(input);
    device ??= gpu();
    const form = frame.layout.source;
    if (input.actor && !singles.has(form)) singles.set(form, [form]);
    device.draw(
      frame,
      input.actor ? singles.get(form) : input.plan.swarm.forms,
      input.actor ? null : input.plan.swarm.timeline,
      input.selected
    );
    const { layout, state, ...stats } = frame;
    return stats;
  }
  function destroy() {
    listeners.abort();
    observer?.disconnect();
    device?.destroy();
    device = null;
  }
  return { draw, sample, reset, destroy };
}
