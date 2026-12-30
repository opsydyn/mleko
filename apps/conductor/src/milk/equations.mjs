// The offline packer embeds this function directly. JS parses a bounded EEL
// grammar into a register tape. All numeric instructions run in milk_eq.blood.
export function createMilkEquations(wasm, reserve, catalogue) {
  const tape = reserve(Uint32Array, 16384);
  const registers = reserve(Float64Array, 1024);
  const random = reserve(Uint32Array, 625);
  const output = reserve(Float32Array, 512 * 6);
  const audio = reserve(Float32Array, 512 * 2);
  // Shared between all four slots. Workers create typed views only once,
  // after the runtime has reserved all of its Wasm memory.
  const shapeFields = reserve(Uint32Array, 128);
  const shapeRows = reserve(Float64Array, 32 * 1024);
  const fixed =
    'x y rad ang zoom zoomexp cx cy sx sy warp rot dx dy aspectx aspecty sample value1 value2 r g b a'.split(
      ' '
    );
  // Slots 23..25 are private parameters of the mesh / custom point batch.
  const transform = fixed.slice(4, 14);
  const clock = 'time frame fps progress bass mid treb bass_att mid_att treb_att'.split(' ');
  const q = Array.from({ length: 32 }, (_, i) => 'q' + (i + 1));
  const inherited = [...clock, ...q];
  const pointInputs = [
    ...inherited,
    ...Array.from({ length: 8 }, (_, i) => 't' + (i + 1)),
    ...'rgba',
  ];
  const unary = new Map(
    Object.entries({
      sin: 10,
      cos: 11,
      tan: 12,
      atan: 13,
      asin: 14,
      acos: 15,
      sqr: 17,
      sqrt: 18,
      trunc: 19,
      exp: 20,
      log: 21,
      log10: 22,
      abs: 23,
      int: 24,
      floor: 24,
      ceil: 25,
      sign: 26,
      bnot: 29,
      rand: 36,
    })
  );
  const binary = new Map(
    Object.entries({
      pow: 8,
      atan2: 16,
      min: 27,
      max: 28,
      band: 30,
      bor: 31,
      above: 32,
      below: 33,
      equal: 34,
      sigmoid: 35,
    })
  );
  const infix = new Map(
    Object.entries({
      '||': [1, 31],
      '&&': [2, 30],
      '|': [3, 7],
      '&': [4, 6],
      '>': [5, 32],
      '<': [5, 33],
      '==': [5, 34],
      '>=': [5, 39],
      '<=': [5, 40],
      '!=': [5, 41],
      '+': [6, 1],
      '-': [6, 2],
      '*': [7, 3],
      '/': [7, 4],
      '%': [8, 5],
      '^': [9, 8],
    })
  );
  const finite = (value) => (Number.isFinite(value) && Math.abs(value) <= 1e30 ? value : 0);
  const count = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(n)));
  const identifier = /^[a-z_]\w*$/;
  // The EEL scanner narrows decimal *integer* tokens to signed 32 bits
  // after a signed 64-bit parse. A dot or exponent keeps double precision.
  function number(token) {
    if (token.length < 10 || !/^\d+$/.test(token)) return Number(token);
    const digits = token.replace(/^0+/, '');
    if (digits.length > 19) return -1;
    const n = BigInt(digits);
    return n > 9223372036854775807n ? -1 : Number(BigInt.asIntN(32, n));
  }

  return function compile(preset, validateOnly = false) {
    // All persistent state belongs to this compiled preset, including random draws.
    // Wasm regions are scratch only: a failed edit cannot disturb a running score.
    const stream = new Uint32Array(625);
    const groups = new Map();
    for (const block of preset.blocks) {
      if (block.name === 'warp' || block.name === 'comp') continue;
      if (!groups.has(block.name)) groups.set(block.name, new Map());
      const lines = groups.get(block.name);
      if (!lines.has(block.index)) lines.set(block.index, block);
    }
    const frameBase = Object.create(null);
    const slots = () => Array.from({ length: 4 }, () => Object.create(null));
    const waveBase = slots(),
      shapeBase = slots();
    const property = (path, fallback) => finite(preset.properties[path]?.value ?? fallback);
    for (const field of catalogue) {
      if (!field.register) continue;
      const bank =
        field.slot === null
          ? frameBase
          : (field.path.startsWith('waves[') ? waveBase : shapeBase)[field.slot];
      const fallback =
        field.register === 'mv_a' ? property('motion.enabled', 0) : field.defaultValue;
      bank[field.register] = Math.fround(property(field.path, fallback));
    }
    const speed = property('warp.speed', 1);
    const reciprocal = 1 / (property('warp.scale', 1) || 1);
    const waveScale = property('wave.scale', 1);
    let remaining = 2000000;

    // Each context has an independent bank. Named registers and constants
    // occupy low addresses. Per-statement scratch grows from the other end.
    function context(names) {
      const slots = new Map(fixed.map((name, i) => [name, i]));
      const initial = new Float64Array(registers.size);
      let next = 26;
      let floor = registers.size;
      let line;
      function fail(message) {
        const where = line ? line.key + ' · ' : '';
        throw Object.assign(Error(where + message), { offset: line?.offset });
      }
      function slot(name, value = 0) {
        if (!slots.has(name)) {
          if (next >= floor) fail('Equation context exceeds 1024 registers');
          slots.set(name, next);
          initial[next++] = value;
        }
        return slots.get(name);
      }
      for (const name of names) slot(name);
      function program(key, repetitions = 1) {
        const lines = groups.get(key);
        groups.delete(key);
        let source = '';
        const ends = [];
        if (lines) {
          // MilkDrop joins numbered fragments without a separator, including
          // identifiers split over lines. Gaps terminate a block, first key wins.
          for (let i = 1; lines.has(i); i++) {
            const row = lines.get(i);
            source += row.text.replace(/^\x60/, '').replace(/\/\/.*$/, '');
            ends.push([source.length, row]);
          }
        }
        const tokens = [
          ...source
            .toLowerCase()
            .matchAll(
              /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|\$pi\b|[a-z_]\w*|[!<>=+*/%-]=|&&|\|\||\S/g
            ),
        ];
        let issued = 0,
          at = 0,
          row = 0,
          statements = 0,
          start = 0,
          temp;
        const code = [];
        const peek = () => tokens[at]?.[0];
        function read() {
          if (!peek()) fail('Incomplete equation');
          const item = tokens[at++];
          while (row < ends.length && ends[row][0] <= item.index) row++;
          line = ends[row]?.[1];
          if (at - start > 512) fail('Equation exceeds 512 tokens');
          return item[0];
        }
        function expect(expected) {
          if (read() !== expected) fail('Expected ' + expected + ' in equation');
        }
        function scratch() {
          if (--temp < next) fail('Equation context exceeds 1024 registers');
          floor = Math.min(floor, temp);
          return temp;
        }
        function emit(op, dst, x = 0, y = 0) {
          if (++issued > tape.size / 4) fail('Equation block exceeds 4096 instructions');
          code.push(op, dst, x, y);
          return dst;
        }
        // Each scratch register is allocated once in a statement. For a
        // complete RHS its final writers (one per branch of an if) can
        // store straight to the destination. Source reads still see the
        // original value until the selected expression finishes. Retain
        // the original instruction budget even for eliminated copies.
        function assignResult(dst, begin, x) {
          if (x < temp) return emit(0, dst, x);
          if (++issued > tape.size / 4) fail('Equation block exceeds 4096 instructions');
          for (let i = begin; i < code.length; i += 4) {
            if (code[i] !== 37 && code[i] !== 38 && code[i + 1] === x) code[i + 1] = dst;
          }
        }
        function call(name, depth) {
          expect('(');
          const x = expression(1, depth);
          const dst = scratch();
          if (name === 'if') {
            // Reserve a branch then patch the forward PC. A skipped rand()
            // must not advance another wave's random stream.
            expect(',');
            const otherwise = code.length + 1;
            emit(37, 0, x);
            assignResult(dst, code.length, expression(1, depth));
            expect(',');
            const done = code.length + 1;
            emit(38, 0);
            code[otherwise] = code.length;
            assignResult(dst, code.length, expression(1, depth));
            code[done] = code.length;
          } else if (unary.has(name)) emit(unary.get(name), dst, x);
          else if (binary.has(name)) {
            expect(',');
            emit(binary.get(name), dst, x, expression(1, depth));
          } else fail('Unsupported equation function ' + name);
          expect(')');
          return dst;
        }
        function expression(min, depth) {
          if (depth > 64) fail('Equation nesting exceeds 64 levels');
          const token = read();
          let x;
          if (token === '(') {
            x = expression(1, depth + 1);
            expect(')');
          } else if (token === '+' || token === '-' || token === '!') {
            x = expression(10, depth + 1);
            if (token !== '+') x = emit(token === '-' ? 9 : 29, scratch(), x);
          } else if (token === '$pi') x = slot(token, Math.PI);
          else if (/^[.\d]/.test(token)) {
            const n = number(token);
            if (!Number.isFinite(n) || Math.abs(n) > 1e30) fail('Invalid equation literal');
            x = slot(token, n);
          } else if (identifier.test(token)) {
            x = peek() === '(' ? call(token, depth + 1) : slot(token);
          } else fail('Unexpected equation token ' + token);
          while (infix.has(peek())) {
            const [precedence, op] = infix.get(peek());
            if (precedence < min) break;
            read();
            const y = expression(precedence + (op === 8 ? 0 : 1), depth + 1);
            x = emit(op, scratch(), x, y);
          }
          return x;
        }
        while (peek()) {
          start = at;
          if (peek() === ';') {
            read();
            continue;
          }
          temp = registers.size;
          const assign = identifier.test(peek()) && /^[+*/%-]?=$/.test(tokens[at + 1]?.[0]);
          if (assign) {
            const dst = slot(read()),
              op = read(),
              begin = code.length,
              x = expression(1, 0);
            if (op === '=') assignResult(dst, begin, x);
            else emit(infix.get(op[0])[1], dst, dst, x);
          } else expression(1, 0);
          if (++statements > 256) fail('Equation block exceeds 256 statements');
          if (peek()) expect(';');
        }
        remaining -= repetitions * issued;
        if (remaining < 0) fail('Preset exceeds the per-frame equation budget');
        return Uint32Array.from(code);
      }
      const state = new Float64Array(registers.size);
      function load(values) {
        for (const name of Object.keys(values)) state[slots.get(name)] = values[name];
      }
      function copy(target, names) {
        for (const name of names) target[name] = state[slots.get(name)];
      }
      function execute(code, mode = 0, n = 0) {
        if (!mode && !code.length) return;
        tape.view.set(code);
        registers.view.set(state.subarray(0, next));
        if (
          !wasm.mleko_equations(
            tape.ptr,
            code.length,
            registers.ptr,
            registers.size,
            random.ptr,
            random.size,
            output.ptr,
            output.size,
            audio.ptr,
            audio.size,
            mode,
            n
          )
        )
          throw Error('Invalid Milk equation batch');
        state.set(registers.view.subarray(0, next));
      }
      function shapeBatch(code, keys, instances) {
        const fields = Uint32Array.from([...keys, ...inherited], (name) => slots.get(name));
        const columns = keys.length;
        if (columns > 32 || fields.length > shapeFields.size) fail('Too many shape fields');
        return () => {
          tape.view.set(code);
          registers.view.set(state.subarray(0, next));
          shapeFields.view.set(fields);
          if (
            !wasm.mleko_shape_instances(
              tape.ptr,
              code.length,
              registers.ptr,
              registers.size,
              random.ptr,
              random.size,
              shapeFields.ptr,
              fields.length,
              shapeRows.ptr,
              shapeRows.size,
              columns,
              instances
            )
          )
            throw Error('Invalid Milk shape batch');
          state.set(registers.view.subarray(0, next));
          return shapeRows.view;
        };
      }
      return {
        shapeBatch,
        program,
        execute,
        load,
        copy,
        state,
        reset() {
          state.set(initial);
        },
        names: () => [...slots.keys()].filter((name) => identifier.test(name)),
        get: (name) => state[slots.get(name)] ?? 0,
        set: (name, value) => {
          state[slots.get(name)] = value;
        },
      };
    }

    const metrics = ['meshx', 'meshy', 'pixelsx', 'pixelsy'];
    const frame = context([...Object.keys(frameBase), ...inherited, ...metrics]);
    const init = frame.program('per_frame_init');
    const animate = frame.program('per_frame');
    const frameKeys = frame.names();
    const vertex = context([...inherited, ...metrics]);
    const pixel = vertex.program('per_pixel', 33 * 25);
    const vars = Object.create(null),
      qStart = Object.create(null);
    const mesh = new Float32Array(33 * 25 * 2);
    const shapes = [],
      waves = [];
    const resets = [];
    const drawShapes = [],
      drawWaves = [];
    for (const [id, base] of waveBase.entries()) {
      const prefix = 'wave_' + id;
      const wave = context([...Object.keys(base), ...inherited, ...pointInputs]);
      const init = wave.program(prefix + '_init');
      const run = wave.program(prefix + '_per_frame');
      const point = context(pointInputs);
      const points = point.program(prefix + '_per_point', base.enabled ? 512 : 0);
      resets.push((load) => {
        wave.reset();
        point.reset();
        wave.load(base);
        wave.load(load);
        wave.execute(init);
      });
      if (!base.enabled) continue;
      const buffer = new Float32Array(512 * 6);
      const result = {
        points: buffer,
        dots: !!base.busedots,
        thick: !!base.bdrawthick,
        additive: !!base.badditive,
      };
      drawWaves.push((input) => {
        for (const name of inherited) wave.set(name, vars[name]);
        wave.load(base);
        wave.execute(run);
        const n = count(wave.get('samples'), 0, 512);
        if (n < 2) return;
        for (const name of pointInputs) point.set(name, wave.get(name));
        const spectrum = !!base.bspectrum;
        const samples = spectrum ? input.spectrum : input.left;
        const other = spectrum ? samples : (input.right ?? samples);
        audio.view.fill(0);
        if (samples) audio.view.set(samples.subarray(0, 512));
        if (other) audio.view.set(other.subarray(0, 512), 512);
        point.state[23] = base.smoothing;
        // EEL PCM is conventionally scaled by 128 before the 0.004 gain.
        point.state[24] = finite(base.scaling * waveScale * (spectrum ? 0.15 : 0.512));
        point.state[25] = spectrum ? 512 - count(base.sep, 0, n - 1) : Math.min(n, 480);
        point.execute(points, 2, n);
        if (result.points.length !== n * 6) result.points = buffer.subarray(0, n * 6);
        result.points.set(output.view.subarray(0, n * 6));
        waves.push(result);
      });
    }
    for (const [id, base] of shapeBase.entries()) {
      const prefix = 'shape_' + id;
      base.num_inst = count(base.num_inst, 1, 1024);
      base.thick = base.thickoutline;
      const keys = [...Object.keys(base), 'instance'];
      const shape = context([...inherited, ...keys]);
      const init = shape.program(prefix + '_init');
      const run = shape.program(prefix + '_per_frame', base.enabled ? base.num_inst : 0);
      resets.push((load) => {
        shape.reset();
        shape.load(base);
        shape.load(load);
        shape.execute(init);
      });
      if (!base.enabled) continue;
      const start = shapes.length;
      for (let i = 0; i < base.num_inst; i++) shapes.push(Object.create(null));
      const execute = shape.shapeBatch(run, keys, base.num_inst);
      drawShapes.push(() => {
        for (const name of inherited) shape.set(name, vars[name]);
        shape.load(base);
        const rows = execute();
        let cursor = 0;
        for (let i = 0; i < base.num_inst; i++) {
          const item = shapes[start + i];
          for (let j = 0; j < keys.length; j++) item[keys[j]] = rows[cursor++];
          item.sides = count(item.sides, 3, 100);
          item.thickoutline = base.thickoutline;
        }
      });
    }
    for (const [key, lines] of groups)
      throw Object.assign(Error('Unsupported equation block ' + key), {
        offset: lines.values().next().value.offset,
      });

    // Draft validation ends before VM initialisation can touch the shared heap.
    if (validateOnly) return;
    function reset() {
      stream[0] = 0x4141f00d;
      for (let i = 1; i < 624; i++)
        stream[i] = Math.imul(1812433253, stream[i - 1] ^ (stream[i - 1] >>> 30)) + i;
      stream[624] = 624;
      random.view.set(stream);
      frame.reset();
      vertex.reset();
      frame.load(frameBase);
      frame.load({ fps: 60, meshx: 32, meshy: 24 });
      frame.execute(init);
      frame.copy(qStart, q);
      for (const initialise of resets) initialise({ fps: 60 });
      stream.set(random.view);
    }
    const result = { vars, mesh, cols: 32, rows: 24, shapes, waves };
    function step(input = {}) {
      random.view.set(stream);
      const width = count(input.width || 1, 1, 65536),
        height = count(input.height || 1, 1, 65536);
      const ax = Math.fround(Math.min(1, width / height)),
        ay = Math.fround(Math.min(1, height / width));
      const dims = { meshx: 32, meshy: 24, pixelsx: width, pixelsy: height };
      frame.load(frameBase);
      frame.load(qStart);
      frame.load(dims);
      vertex.load(dims);
      for (const name of clock) {
        const value =
          name === 'time'
            ? Math.fround(finite(input.time))
            : finite(input[name] ?? (name === 'fps' ? 60 : 0));
        frame.set(name, value);
        vertex.set(name, value);
      }
      frame.load({ aspectx: Math.fround(1 / ax), aspecty: Math.fround(1 / ay) });
      // Bind before EEL so local expressions see the controls. Reassert
      // explicitly conducted outputs for the mesh, shaders and geometry.
      if (input.drive) frame.load(input.drive);
      frame.execute(animate);
      if (input.drive) frame.load(input.drive);
      frame.copy(vars, frameKeys);
      for (const name of [...q, ...transform]) vertex.set(name, vars[name]);
      vertex.load({ aspectx: ax, aspecty: ay });
      vertex.state[23] = finite(input.time * speed);
      vertex.state[24] = finite(reciprocal);
      vertex.execute(pixel, 1);
      mesh.set(output.view.subarray(0, mesh.length));
      for (const draw of drawShapes) draw();
      waves.length = 0;
      for (const draw of drawWaves) draw(input);
      stream.set(random.view);
      return result;
    }
    reset();
    return { reset, step };
  };
}
