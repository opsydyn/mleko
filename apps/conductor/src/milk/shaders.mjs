import { compileMilkSIMD } from './simd.mjs';
import { createMilkNoise } from './noise.mjs';

// Lower the bounded MilkDrop shader subset once. Both the Blood fragment
// VM and WebGL read that same register program. No identifiers, statements or
// text from the preset are interpolated into a GPU program.
export function createMilkShaders(wasm, reserve) {
  const capacity = 262144,
    maxOps = 768,
    maxRegisters = 2048;
  const program = reserve(Uint32Array, maxOps * 5 + 5);
  const regs = reserve(Float32Array, maxRegisters);
  // Scalar and SIMD draws run sequentially, so the upsampler can reuse
  // both scalar input planes and borrow the display output as scratch.
  const displayLimit = 2097152;
  const image = reserve(Uint8Array, displayLimit * 4);
  const blur = reserve(Uint8Array, displayLimit * 4);
  const uv = reserve(Float32Array, capacity * 2);
  const curve = reserve(Uint8Array, 65536);
  const planes = 5;
  const fields = reserve(Float32Array, planes * displayLimit);
  let gamma = null,
    previousKernel,
    previousW,
    previousH,
    previousOW,
    previousOH;
  const wideLimit = 335000;
  const output = reserve(Uint8Array, displayLimit * 4);

  // Opcode order also defines engine/milk_shader.blood::shader_scalar.
  const ops =
    '+ - * / saturate lerp smoothstep step min max pow abs sin cos exp sqrt frac floor atan2 sign log tan clamp ceil GetMain GetBlur1 PC PW FW GetBlur2 GetBlur3'.split(
      ' '
    );
  const arity = [2, 2, 2, 2, 1, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 3, 1];
  ops[51] = 'choose';
  arity[51] = 3;
  const readsImage = (op) => op >= 24 && op !== 51;
  const samplers = new Map([
    ['sampler_main', 'GetMain'],
    ['sampler_blur1', 'GetBlur1'],
    ['sampler_blur2', 'GetBlur2'],
    ['sampler_blur3', 'GetBlur3'],
    ['sampler_pc_main', 'PC'],
    ['sampler_pw_main', 'PW'],
    ['sampler_fc_main', 'GetMain'],
    ['sampler_fw_main', 'FW'],
  ]);
  const noise = createMilkNoise(reserve, ops, arity, samplers);
  const uniforms = [
    'time',
    'frame',
    'fps',
    'bass',
    'mid',
    'treb',
    'bass_att',
    'mid_att',
    'treb_att',
    ...Array.from({ length: 32 }, (_, i) => 'q' + (i + 1)),
  ];
  // Keep texture metrics in the last eight uniform slots. The SIMD compiler
  // recognises these as fixed for the lifetime of a viewport.
  const ext = uniforms.length;
  const metrics = ext + 36;
  const values = new Float32Array(metrics + 8);
  const phases = [
    [1.2, 3.9, 2.5, 5.4],
    [2.7, 5.3, 4.5, 3.8],
  ];
  const rates = [
    [0.329, 1.293, 5.07, 20.051],
    [0.005, 0.0085, 0.0133, 0.0217],
  ];
  // projectM's Park-Miller stream advances by 184 draws for each stage
  // constructor and by 28 per stage per frame. Jump to the numbered frame
  // so seeks, WebGL switches and independent workers see the same values.
  function randomVector(out, offset, skip) {
    let state = 1n,
      factor = 16807n;
    while (skip > 0) {
      if (skip % 2) state = (state * factor) % 2147483647n;
      factor = (factor * factor) % 2147483647n;
      skip = Math.floor(skip / 2);
    }
    let v = Number(state);
    for (let i = 0; i < 4; i++) {
      v = (v * 16807) % 2147483647;
      out[offset + i] = (v % 7381) / 7380;
    }
  }
  function shaderInputs(words, stage, layout) {
    const roam = ['roam_cos', 'roam_sin', 'slow_roam_cos', 'slow_roam_sin'].some((n) =>
      words.has(n)
    );
    const hue = words.has('hue_shader');
    const frameRandom = words.has('rand_frame');
    const preset = words.has('rand_preset') ? new Float32Array(4) : null;
    const stageIndex = Number(stage === 'comp' && layout.warp);
    if (preset) randomVector(preset, 0, 184 * stageIndex);
    return function inputs(vars, w, h) {
      const f = Math.fround;
      uniforms.forEach((name, i) => {
        values[i] = Number.isFinite(f(vars[name])) ? vars[name] : 0;
      });
      const t = values[0];
      if (preset) values.set(preset, ext);
      if (frameRandom) {
        const frame = Math.max(0, Math.trunc(values[1])) % 2147483646;
        randomVector(values, ext + 4, layout.count * (184 + 28 * frame) + 28 * stageIndex);
      }
      if (roam)
        for (let g = 0; g < 2; g++)
          for (let lane = 0; lane < 4; lane++) {
            const angle = f(t * f(rates[g][lane]) + f(phases[g][lane]));
            values[ext + 8 + 8 * g + lane] = 0.5 + 0.5 * f(Math.cos(angle));
            values[ext + 12 + 8 * g + lane] = 0.5 + 0.5 * f(Math.sin(angle));
          }
      if (hue)
        for (let i = 0; i < 4; i++) {
          const shade = (rate, phase, stride) =>
            f(0.6) + f(0.3) * Math.sin(f(f(f(f(t * 30) * f(rate)) + phase) + stride * i));
          const r = shade(0.0143, 3, 21),
            g = shade(0.0107, 1, 13),
            b = shade(0.0129, 6, 9);
          const gain = 0.5 / Math.max(r, g, b);
          values.set([0.5 + gain * r, 0.5 + gain * g, 0.5 + gain * b], ext + 24 + 3 * i);
        }
      const m = Math.max(w, h);
      values.set([w, h, 1 / w, 1 / h, w / m, h / m, m / w, m / h], metrics);
      return values;
    };
  }

  function compile(lines, stage, layout) {
    if (!lines.length) return null;
    const tokens = [];
    let line = lines[0],
      inComment = false;
    function fail(message, block = line) {
      throw Object.assign(Error('Milk ' + stage + ' · ' + block.key + ' · ' + message), {
        offset: block.offset,
      });
    }
    const token =
      /\s+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[fF]?|\.\d+(?:[eE][+-]?\d+)?[fF]?|[A-Za-z_]\w*|[+*/!%=<>-]=|\+\+|--|&&|\|\||./gy;
    for (const row of lines) {
      const text = row.text.replace(/^\s*`/, '');
      for (let i = 0; i < text.length; ) {
        if (inComment) {
          const close = text.indexOf('*/', i);
          if (close < 0) break;
          i = close + 2;
          inComment = false;
        } else if (text.startsWith('//', i)) break;
        else if (text.startsWith('/*', i)) {
          i += 2;
          inComment = true;
        } else {
          token.lastIndex = i;
          const word = token.exec(text)?.[0];
          if (!word) fail('Invalid shader token', row);
          if (word.trim())
            tokens.push({ word: stage === 'comp' && word === 'uv_orig' ? 'uv' : word, row });
          if (tokens.length > 8192) fail('Shader exceeds 8192 tokens', row);
          i += word.length;
        }
      }
    }
    if (inComment) fail('Unclosed block comment', lines.at(-1));
    if (!tokens.length) return null;
    let pos = 0;
    function peek() {
      return tokens[pos]?.word;
    }
    function take(expected) {
      const next = tokens[pos++];
      if (next) line = next.row;
      if (!next || (expected && next.word !== expected))
        fail('Expected ' + (expected || 'a shader expression'));
      return next.word;
    }
    function accept(word) {
      if (peek() !== word) return false;
      take();
      return true;
    }

    // Swizzles and assignments are just register renames. There is no mutable
    // storage in the resulting straight-line program except its RGB destination.
    const code = [],
      constants = new Map(),
      registers = new Map();
    const words = new Set(tokens.map((t) => t.word));
    const inputs = shaderInputs(words, stage, layout);
    const tex = metrics + 4;
    registers.set('uv', [0, 1]);
    registers.set('uv_orig', stage === 'warp' ? [2, 3] : [0, 1]);
    uniforms.forEach((name, i) => registers.set(name, [4 + i]));
    registers.set('texsize', [tex, tex + 1, tex + 2, tex + 3]);
    registers.set('aspect', [tex + 4, tex + 5, tex + 6, tex + 7]);
    const names = [
      'rand_preset',
      'rand_frame',
      'roam_cos',
      'roam_sin',
      'slow_roam_cos',
      'slow_roam_sin',
    ];
    names.forEach((name, i) =>
      registers.set(
        name,
        Array.from({ length: 4 }, (_, lane) => 4 + ext + 4 * i + lane)
      )
    );
    const banks = Array.from({ length: 8 }, (_, i) => '_q' + 'abcdefgh'[i]);
    banks.forEach((name, i) =>
      registers.set(
        name,
        Array.from({ length: 4 }, (_, lane) => registers.get('q' + (i * 4 + 1 + lane))[0])
      )
    );
    const literalBySlot = new Map();
    let cursor = 4 + values.length,
      samples = 0,
      primary = 0;
    function alloc(n) {
      cursor += n;
      if (cursor > maxRegisters) fail('Too many registers in shader');
      return cursor - n;
    }
    function literal(value) {
      value = Math.fround(value);
      if (!Number.isFinite(value)) fail('Expected a finite float');
      if (!constants.has(value)) constants.set(value, alloc(1));
      const slot = constants.get(value);
      literalBySlot.set(slot, value);
      return slot;
    }
    const zero = literal(0),
      one = literal(1);
    registers.set('ret', [zero, zero, zero]);
    noise.sizes(registers, literal);
    const nonnegative = new Set([zero, one]);
    function emit(name, a, b = 0, c = 0) {
      const op = ops.indexOf(name);
      if (readsImage(op)) {
        if (++samples > 24) fail('Shader exceeds 24 total texture samples');
        if (!name.startsWith('GetBlur') && ++primary > 16)
          fail('Shader exceeds 16 texture samples excluding blur');
      }
      const dst = alloc(readsImage(op) ? 4 : 1);
      if (code.length >= maxOps * 5) fail('Shader exceeds ' + maxOps + ' scalar instructions');
      code.push(op, dst, a, b, c);
      if (name === 'saturate' || name === 'abs') nonnegative.add(dst);
      return dst;
    }
    function broadcast(v, n) {
      if (v.length === n) return v;
      if (v.length === 1) return Array(n).fill(v[0]);
      fail('Expected ' + n + ' components, got ' + v.length);
    }
    function lanes(word, n) {
      const alphabet = /^[rgba]{1,4}$/.test(word) ? 'rgba' : 'xyzw';
      const indices = [...word].map((c) => alphabet.indexOf(c));
      if (indices.length > 4 || indices.some((i) => i < 0 || i >= n))
        fail('Invalid swizzle .' + word);
      return indices;
    }
    function dot(a, b) {
      if (a.length !== b.length) fail('Expected matching vector widths');
      return a.map((v, i) => emit('*', v, b[i])).reduce((x, y) => emit('+', x, y));
    }
    // Integer counters and 2 x 2 matrices retain their types until lowered
    // to scalar slots. The VM represents small integral values exactly in f32.
    function integer(id) {
      return Object.assign([id], { integer: true });
    }
    function matrix(v) {
      if (v.length !== 4) fail('Expected four matrix elements');
      return Object.assign(v.slice(), { matrix: true });
    }
    function truncate(id) {
      if (literalBySlot.has(id)) return literal(Math.trunc(literalBySlot.get(id)));
      return emit('*', emit('sign', id), emit('floor', emit('abs', id)));
    }
    function truth(id) {
      return emit('abs', emit('sign', id));
    }
    function invert(id) {
      return emit('-', one, id);
    }
    function asScalar(v) {
      if (v.length !== 1) fail('Expected a scalar');
      return v[0];
    }
    function choose(predicate, yes, no) {
      const cond = asScalar(predicate);
      if (yes.matrix || no.matrix) fail('Conditional matrix selection requires a statement');
      const n = Math.max(yes.length, no.length);
      const a = broadcast(yes, n),
        b = broadcast(no, n);
      const result = a.map((id, i) => (id === b[i] ? id : emit('choose', b[i], id, cond)));
      if (yes.integer && no.integer) result.integer = true;
      return result;
    }
    function product(a, b) {
      if (a.matrix && b.length === 2 && !b.matrix)
        return [dot(a.slice(0, 2), b), dot(a.slice(2), b)];
      if (b.matrix && a.length === 2 && !a.matrix)
        return [dot(a, [b[0], b[2]]), dot(a, [b[1], b[3]])];
      fail('Expected a float2 vector and a float2x2 matrix');
    }
    function call(name, args, literalExponent = false) {
      const [a, b] = args;
      if (name === 'mul' && args.length === 2 && (a.matrix || b.matrix)) return product(a, b);
      if (args.some((x) => x.matrix)) fail('Use mul for a matrix product');
      if (name === 'int' && args.length === 1) return integer(truncate(asScalar(a)));
      if (name === 'float2x2') return matrix(args.flat());
      if (/^float[1-4]?$/.test(name)) {
        const n = Number(name[5] || 1);
        return broadcast(args.flat(), n);
      }
      if (name === 'GetMain' || name === 'GetPixel' || /^GetBlur[123]$/.test(name)) {
        if (args.length !== 1 || a.length < 2) fail(name + ' expects float2');
        const base = emit(name === 'GetPixel' ? 'GetMain' : name, a[0], a[1]);
        return [base, base + 1, base + 2];
      }
      if (name === 'dot' && args.length === 2) return [dot(a, b)];
      if (name === 'length' && args.length === 1) return [emit('sqrt', dot(a, a))];
      if (name === 'normalize' && args.length === 1) return call('/', [a, call('length', [a])]);
      if (name === 'rsqrt' && args.length === 1)
        return call('sqrt', args).map((x) => emit('/', one, x));
      if (name === 'lum' && args.length === 1) {
        const color = a.length === 1 ? broadcast(a, 3) : a;
        return [dot(color, [0.32, 0.49, 0.29, 0].slice(0, color.length).map(literal))];
      }
      if (name === 'mul') name = '*';
      if (args.length === 2 && ['<', '>', '<=', '>=', '==', '!=', '&&', '||'].includes(name)) {
        const x = asScalar(a),
          y = asScalar(b);
        switch (name) {
          case '<':
            return [invert(emit('step', y, x))];
          case '>':
            return [invert(emit('step', x, y))];
          case '<=':
            return [emit('step', x, y)];
          case '>=':
            return [emit('step', y, x)];
          case '==':
            return [invert(truth(emit('-', x, y)))];
          case '!=':
            return [truth(emit('-', x, y))];
          case '&&':
            return [emit('*', truth(x), truth(y))];
          case '||':
            return [emit('max', truth(x), truth(y))];
        }
      }
      const typedInt = args.length === 2 && a.integer && b.integer;
      if (typedInt && ['+', '-', '*', '/', '%'].includes(name)) {
        if (name === '%')
          return integer(emit('-', a[0], emit('*', b[0], truncate(emit('/', a[0], b[0])))));
        const result = emit(name, a[0], b[0]);
        return integer(name === '/' ? truncate(result) : result);
      }
      const index = ops.indexOf(name);
      const count = name === '%' ? 2 : index < 24 && arity[index];
      if (!count) fail('Unsupported shader function ' + name);
      if (args.length !== count) fail(name + ' expects ' + count + ' arguments');
      // HLSL arithmetic keeps the shared leading lanes of mixed vectors.
      // Scalars still broadcast to all destination lanes.
      const widths = args.filter((v) => v.length > 1).map((v) => v.length);
      const n = widths.length ? Math.min(...widths) : 1;
      const v = args.map((arg) => broadcast(arg.slice(0, n), n));
      if (name === '%')
        return v[0].map((x, i) => {
          const y = v[1][i];
          return emit('-', x, emit('*', y, emit('floor', emit('/', x, y))));
        });
      // projectM 4.1.8's authentic profile uses absolute shader domains.
      if (name === 'pow' && literalExponent) {
        if (b[0] === one) return v[0];
        if (b[0] === zero) return Array(n).fill(one);
      }
      if (name === 'pow' || name === 'sqrt' || name === 'log')
        v[0] = v[0].map((r) => (nonnegative.has(r) ? r : emit('abs', r)));
      return Array.from({ length: n }, (_, i) => emit(name, ...v.map((arg) => arg[i])));
    }
    function polar(name) {
      const p = call('-', [stage === 'comp' ? [0, 1] : [2, 3], [literal(0.5)]]);
      const aspect = registers.get('aspect').slice(0, 2);
      const [x, y] = call('*', [p, aspect]);
      if (name === 'rad')
        return call('/', [call('length', [[x, y]]), call('length', [aspect])]).map((k) =>
          emit('*', k, literal(2))
        );
      const a = emit('atan2', y, x),
        tau = literal(Math.PI * 2);
      return [emit('*', tau, emit('frac', emit('/', a, tau)))];
    }
    for (const [name, val] of [
      ['M_PI', Math.PI],
      ['M_PI_2', Math.PI * 2],
      ['M_INV_PI_2', 1 / (Math.PI * 2)],
    ])
      if (words.has(name)) registers.set(name, [literal(val)]);
    for (const name of ['rad', 'ang']) if (words.has(name)) registers.set(name, polar(name));
    if (stage === 'comp' && words.has('hue_shader')) {
      // Bilinear counterpart of the reference composite's four hue corners.
      const hue = 4 + ext + 24;
      registers.set(
        'hue_shader',
        [0, 1, 2].map((i) =>
          emit(
            'lerp',
            emit('lerp', hue + i + 3, hue + i, 0),
            emit('lerp', hue + i + 9, hue + i + 6, 0),
            1
          )
        )
      );
    }
    const declaredSamplers = new Map();
    const missingImages = new Set();
    const imageBase = (name) => name.replace(/^(fc|fw|pc|pw)_/i, '').toLowerCase();
    const missing = (name) => {
      const base = imageBase(name);
      return (
        base !== 'idlem' &&
        base !== 'idleheadphones' &&
        !samplers.has('sampler_' + base) &&
        !/^rand(0\d|1[0-5])/.test(base) &&
        !/^(noise|noisevol|blur)/.test(base)
      );
    };
    function sample(name) {
      const volume = name.toLowerCase() === 'tex3d';
      const sampler = take().toLowerCase();
      const dimension = declaredSamplers.get(sampler);
      if (dimension && dimension !== (volume ? 3 : 2)) fail('Sampler dimension mismatch');
      const mode =
        samplers.get(sampler) ??
        (declaredSamplers.has(sampler) && layout.external.aliases.get(sampler));
      take(',');
      let coord = expression();
      if (coord.matrix) fail('Invalid sampler coordinates');
      if (coord.length === 1 && !volume) coord = broadcast(coord, 2);
      if (coord.length < (volume ? 3 : 2))
        fail(name + ' expects float' + (volume ? 3 : 2) + ' coordinates');
      if (!mode) {
        // The Authentic profile resolves a declared but unavailable 2D
        // image to a 1 x 1 opaque black texel. Never fetch a path from a preset.
        if (!volume && declaredSamplers.has(sampler) && missing(sampler.slice(8))) {
          missingImages.add(imageBase(sampler.slice(8)));
          return [zero, zero, zero, one];
        }
        fail('Unknown sampler ' + sampler);
      }
      if (mode.startsWith('Noise3') !== volume) fail('Sampler dimension mismatch');
      const k = emit(mode, coord[0], coord[1], volume ? coord[2] : zero);
      return [k, k + 1, k + 2, k + 3];
    }
    const priorities = new Map([
      ['||', 1],
      ['&&', 2],
      ['==', 3],
      ['!=', 3],
      ['<', 4],
      ['<=', 4],
      ['>', 4],
      ['>=', 4],
      ['+', 5],
      ['-', 5],
      ['*', 6],
      ['/', 6],
      ['%', 6],
    ]);
    let depth = 0;
    const integerLiterals = words.has('int');
    function expression(min = 0, groupedScalar = false) {
      if (++depth > 48) fail('Shader expression nested too deeply');
      const word = take();
      let v;
      if (word === '(') {
        v = expression();
        // projectM expands the first scalar in vector * (scalar, scalar).
        if (groupedScalar)
          while (accept(',')) {
            asScalar(v);
            asScalar(expression());
          }
        take(')');
      } else if (word === '-' || word === '+' || word === '!') {
        v = expression(7);
        if (word === '-') v = call('-', [v.integer ? integer(zero) : [zero], v]);
        if (word === '!') v = [invert(truth(asScalar(v)))];
      } else if (/^[.\d]/.test(word)) {
        const id = literal(Number(word.replace(/[fF]$/, '')));
        v = integerLiterals && /^\d+$/.test(word) ? integer(id) : [id];
      } else if (!/^[A-Za-z_]\w*$/.test(word)) {
        fail('Expected a shader expression');
      } else if (accept('(')) {
        if (/^tex[23]d$/i.test(word)) {
          v = sample(word);
        } else {
          const args = [expression()];
          let literalExponent = false;
          while (accept(',')) {
            if (args.length >= 4) fail('Too many function arguments');
            const start = pos;
            args.push(expression());
            if (word === 'pow' && pos === start + 1 && /^[.\d]/.test(tokens[start].word))
              literalExponent = true;
          }
          v = call(word, args, literalExponent);
        }
        take(')');
      } else {
        v = registers.get(word);
        if (!v) fail('Unknown shader input ' + word);
      }
      while (accept('.')) {
        if (v.matrix) fail('Invalid matrix swizzle');
        v = lanes(take(), v.length).map((i) => v[i]);
      }
      while (true) {
        const next = peek(),
          level = priorities.get(next) ?? -1;
        if (level < min) break;
        take();
        v = call(next, [v, expression(level + 1, next === '*' && v.length > 1)]);
      }
      if (!min && accept('?')) {
        const yes = expression();
        take(':');
        v = choose(v, yes, expression());
      }
      depth--;
      return v;
    }
    const builtins = new Set(registers.keys());
    const typePattern = /^(?:float(?:[1-4]|2x2)?|int)$/;
    const readonly = (name) =>
      name === 'uv_orig' ||
      name === 'aspect' ||
      name === 'texsize' ||
      name.startsWith('texsize_') ||
      name.startsWith('M_');
    const scopes = [new Map()];
    const loopKeys = new Set();
    let writes = false,
      expanded = 0,
      iterations = 0;
    function assign(name, v) {
      if (loopKeys.has(name)) fail('Cannot write a loop bound or counter in its body');
      registers.set(name, v);
      if (name === 'ret') writes = true;
      // The eight packed float4 names alias q1..q32 even after writes.
      const bank = banks.indexOf(name);
      if (bank !== -1) v.forEach((id, i) => registers.set('q' + (bank * 4 + i + 1), [id]));
      else if (/^q(?:[1-9]|[12]\d|3[012])$/.test(name)) {
        const i = Number(name.slice(1)) - 1;
        const key = banks[i >> 2],
          copy = registers.get(key).slice();
        copy[i % 4] = v[0];
        registers.set(key, copy);
      }
    }
    function store(name, decl = false) {
      const old = registers.get(name);
      if (!old || readonly(name)) fail('Invalid shader destination ' + name);
      if (!decl && old.matrix && peek() === '.') fail('Invalid matrix target');
      const mask = !decl && accept('.') ? lanes(take(), old.length) : old.map((_, i) => i);
      if (new Set(mask).size !== mask.length) fail('Repeated destination swizzle');
      const op = take();
      if (!['=', '+=', '-=', '*=', '/=', '%='].includes(op) || (decl && op !== '='))
        fail('Expected assignment');
      let v;
      if (old.matrix && accept('{')) {
        const elements = [asScalar(expression())];
        while (accept(',')) {
          if (elements.length === 4) fail('Too many matrix elements');
          elements.push(asScalar(expression()));
        }
        take('}');
        v = matrix(elements);
      } else v = expression();
      if (old.matrix || v.matrix) {
        if (!old.matrix || !v.matrix || op !== '=') fail('Expected a float2x2 assignment');
        assign(name, v);
        return;
      }
      if (op !== '=') v = call(op[0], [old.integer ? old : mask.map((i) => old[i]), v]);
      if (old.integer) {
        const id = asScalar(v);
        assign(name, integer(v.integer ? id : truncate(id)));
        return;
      }
      v = broadcast(v.slice(0, mask.length), mask.length);
      const result = old.slice();
      mask.forEach((k, i) => (result[k] = v[i]));
      assign(name, result);
    }
    function declaration() {
      const type = take();
      do {
        const name = take();
        if (!/^[A-Za-z_]\w*$/.test(name)) fail('Expected a shader variable');
        const scope = scopes.at(-1);
        if (scope.has(name) || loopKeys.has(name)) fail('Duplicate shader variable ' + name);
        if (scopes.length === 1 && type === 'float4' && /^texsize_\w+$/.test(name)) {
          if (!registers.has(name)) {
            const key = name.slice(8).toLowerCase();
            if (layout.external.aliases.has('sampler_' + key)) {
              registers.set(name, [256, 256, 1 / 256, 1 / 256].map(literal));
            } else {
              if (!missing(key)) fail('Unsupported texture size ' + name);
              missingImages.add(imageBase(key));
              registers.set(name, [one, one, one, one]);
            }
          }
          scope.set(name, registers.get(name));
          continue;
        }
        if (builtins.has(name) || readonly(name)) fail('Duplicate shader variable ' + name);
        if (registers.size >= 512) fail('Shader exceeds variable budget');
        scope.set(name, registers.get(name));
        const initial =
          type === 'int'
            ? integer(zero)
            : type === 'float2x2'
              ? matrix([zero, zero, zero, zero])
              : Array(Number(type[5] || 1)).fill(zero);
        registers.set(name, initial);
        if (peek() === '=') store(name, true);
      } while (accept(','));
      take(';');
    }
    function scoped(body) {
      if (scopes.length >= 32) fail('Shader blocks nested too deeply');
      const saved = new Map();
      scopes.push(saved);
      body();
      for (const [name, old] of saved) {
        if (old) registers.set(name, old);
        else registers.delete(name);
      }
      scopes.pop();
    }
    function block() {
      take('{');
      scoped(() => {
        while (!accept('}')) statement();
      });
    }
    function arm() {
      if (peek() === '{') block();
      else scoped(statement);
    }
    function branch() {
      take('(');
      const test = asScalar(expression());
      take(')');
      // Both pure paths lower to immutable registers. A real select masks
      // non-finite values on the unchosen path without a multiply by zero.
      const start = new Map(registers);
      arm();
      const yes = new Map(registers);
      for (const [name, value] of start) registers.set(name, value);
      if (accept('else')) arm();
      for (const [name, left] of yes) {
        const right = registers.get(name);
        if (left === right) continue;
        const result = left.map((v, i) => (v === right[i] ? v : emit('choose', right[i], v, test)));
        registers.set(
          name,
          left.integer ? integer(result[0]) : left.matrix ? matrix(result) : result
        );
      }
    }
    function staticInt(id) {
      const value = literalBySlot.get(id);
      if (!Number.isInteger(value) || Math.abs(value) > 16777215)
        fail('Expected a literal small integer loop bound');
      return value;
    }
    // Only unroll loops with statically known trip counts. Existing bytecode
    // and texture limits count every iteration, including nested loops.
    function loop(forLoop) {
      take('(');
      let key;
      if (forLoop) {
        const type = peek();
        if (type === 'int' || type === 'float') {
          key = tokens[pos + 1]?.word;
          declaration();
        } else {
          key = take();
          store(key);
          take(';');
        }
      }
      const counter = take(),
        slot = registers.get(counter);
      if (
        !slot ||
        slot.length !== 1 ||
        builtins.has(counter) ||
        loopKeys.has(counter) ||
        (forLoop && counter !== key)
      )
        fail('Expected a local scalar loop counter');
      const start = staticInt(slot[0]);
      const cmp = take();
      if (!['<=', '<', '>=', '>'].includes(cmp)) fail('Expected a bounded loop comparison');
      const bound = take();
      const limit = registers.get(bound);
      const end = limit ? staticInt(asScalar(limit)) : Number(bound);
      if (!Number.isInteger(end) || Math.abs(end) > 16777215 || counter === bound)
        fail('Invalid loop bound');
      const ascending = cmp[0] === '<';
      const step = ascending ? 1 : -1;
      const count = Math.max(0, (end - start) * step + Number(cmp.length === 2));
      // Requiring a positive count lets us check the entire body even for
      // constant inputs, including unknown identifiers and invalid writes.
      if (count < 1 || count > 32 || iterations + count > 64)
        fail('Loop needs 1–32 static iterations within the 64-iteration budget');
      iterations += count;
      function update() {
        take(counter);
        take(ascending ? '++' : '--');
      }
      if (forLoop) {
        take(';');
        update();
      }
      take(')');
      take('{');
      const bodyStart = pos;
      const savedKeys = new Set(loopKeys);
      loopKeys.add(counter);
      if (limit) loopKeys.add(bound);
      const setCounter = (value) => {
        const id = literal(value);
        registers.set(counter, slot.integer ? integer(id) : [id]);
      };
      for (let i = 0; i < count; i++) {
        setCounter(start + i * step);
        pos = bodyStart;
        scoped(() => {
          while (peek() !== '}') {
            if (!forLoop && peek() === counter && ['++', '--'].includes(tokens[pos + 1]?.word))
              break;
            statement();
          }
          if (!forLoop) {
            update();
            take(';');
          }
          take('}');
        });
      }
      for (const name of [counter, bound]) if (!savedKeys.has(name)) loopKeys.delete(name);
      setCounter(start + count * step);
    }
    function statement() {
      if (++expanded > 8192) fail('Expanded shader exceeds statement budget');
      if (accept(';')) return;
      if (peek() === '{') return block();
      if (accept('if')) return branch();
      if (accept('while')) return loop(false);
      if (accept('for')) return scoped(() => loop(true));
      if (typePattern.test(peek())) return declaration();
      store(take());
      take(';');
    }
    while (peek() !== 'shader_body') {
      if (accept(';')) continue;
      if (typePattern.test(peek())) declaration();
      else if (accept('sampler') || accept('sampler2D') || accept('sampler3D')) {
        const name = take().toLowerCase();
        if (!/^sampler_\w+$/.test(name) || declaredSamplers.has(name))
          fail('Invalid sampler declaration');
        const kind = tokens[pos - 2].word;
        declaredSamplers.set(name, kind === 'sampler3D' ? 3 : kind === 'sampler2D' ? 2 : 0);
        take(';');
      } else fail('Expected shader_body or shader declaration', tokens[pos]?.row);
    }
    take('shader_body');
    block();
    if (peek()) fail('Unexpected text after shader_body', tokens[pos].row);
    if (!writes) fail('Shader must write ret');
    code.push(...registers.get('ret'));
    return executable(
      new Uint32Array(code),
      constants,
      cursor,
      stage,
      inputs,
      Object.freeze([...missingImages]),
      layout.external
    );
  }

  function emitGL(code, constants) {
    const source = [
      'uniform highp sampler2D uMain, uBlur1, uBlur2, uBlur3;',
      'uniform highp float milkInputs[' + values.length + '];',
      'vec3 milkShader(vec2 uv, vec2 uv_orig) {',
    ];
    // One texture unit may have multiple sampler modes in a single shader.
    // Fetch point and repeat samples explicitly, leaving the host's default
    // GL_LINEAR / CLAMP_TO_EDGE settings untouched.
    const extra = new Set();
    const names = ['uv.x', 'uv.y', 'uv_orig.x', 'uv_orig.y'];
    values.forEach((_, i) => {
      names[i + 4] = 'milkInputs[' + i + ']';
    });
    for (const [value, id] of constants) {
      names[id] = /[.e]/i.test(String(value)) ? String(value) : value + '.0';
    }
    const aliases = new Map([
      ['lerp', 'mix'],
      ['frac', 'fract'],
      ['atan2', 'atan'],
    ]);
    for (let i = 0; i < code.length - 3; i += 5) {
      const op = code[i],
        slot = code[i + 1],
        name = ops[op];
      const a = names[code[i + 2]],
        b = names[code[i + 3]],
        c = names[code[i + 4]];
      const dst = 's' + slot;
      if (readsImage(op)) {
        const coord = 'vec2(' + a + ',' + b + ')';
        let sample;
        if (noise.has(op)) {
          sample = noise.glsl(op, extra, a, b, c);
        } else if (op === 24 || name.startsWith('GetBlur')) {
          sample = 'texture(' + (op === 24 ? 'uMain' : 'uBlur' + name.at(-1)) + ',' + coord + ')';
        } else if (name === 'FW') {
          extra.add(`vec4 milkRepeat(vec2 p) {
  ivec2 size = textureSize(uMain,0);
  vec2 texel = fract(p) * vec2(size) - 0.5;
  ivec2 lo = (ivec2(floor(texel)) + size) % size;
  ivec2 hi = (lo + 1) % size;
  vec2 f = fract(texel);
  vec4 a = mix(texelFetch(uMain,lo,0),texelFetch(uMain,ivec2(hi.x,lo.y),0),f.x);
  vec4 b = mix(texelFetch(uMain,ivec2(lo.x,hi.y),0),texelFetch(uMain,hi,0),f.x);
  return mix(a,b,f.y);
}`);
          sample = 'milkRepeat(' + coord + ')';
        } else {
          extra.add(`vec4 milkPoint(vec2 p) {
  ivec2 size = textureSize(uMain,0);
  return texelFetch(uMain,min(ivec2(p * vec2(size)),size - 1),0);
}`);
          sample =
            name === 'PW'
              ? 'milkPoint(fract(' + coord + '))'
              : 'milkPoint(clamp(' + coord + ',0.0,1.0))';
        }
        source.push('  vec4 ' + dst + ' = ' + sample + ';');
        for (let j = 0; j < 4; j++) names[slot + j] = dst + '.' + 'rgba'[j];
      } else {
        const expr =
          op === 51
            ? '(' + c + ' != 0.0 ? ' + b + ' : ' + a + ')'
            : op < 4
              ? a + ' ' + name + ' ' + b
              : name === 'saturate'
                ? 'clamp(' + a + ',0.0,1.0)'
                : (aliases.get(name) || name) + '(' + [a, b, c].slice(0, arity[op]).join(',') + ')';
        source.push('  float ' + dst + ' = ' + expr + ';');
        names[slot] = dst;
      }
    }
    source.push(
      '  return vec3(' + Array.from(code.slice(-3), (id) => names[id]).join(',') + ');',
      '}'
    );
    source.splice(2, 0, ...extra);
    return source.join('\n') + '\n';
  }

  // Scalar instructions only read earlier definitions. Stable grouping moves
  // constants and uniforms to the first pixel of a frame, and y-only work
  // (gradients, horizontal bands) to the first pixel of each scanline.
  function schedule(code, stage) {
    const groups = [[], [], []];
    const rate = new Uint8Array(maxRegisters);
    rate.set([2, stage === 'warp' ? 2 : 1, 2, 1]);
    for (let i = 0; i < code.length - 3; i += 5) {
      const op = code[i],
        slot = code[i + 1];
      let frequency = 0;
      for (let arg = 0; arg < (arity[op] ?? 2); arg++) {
        frequency = Math.max(frequency, rate[code[i + 2 + arg]]);
      }
      rate.fill(frequency, slot, slot + (readsImage(op) ? 4 : 1));
      groups[frequency].push(...code.subarray(i, i + 5));
    }
    const [frame, row, pixels] = groups;
    return new Uint32Array([
      frame.length,
      frame.length + row.length,
      ...frame,
      ...row,
      ...pixels,
      ...code.subarray(-3),
    ]);
  }

  // Match the constant arithmetic used by WebGL's software composite.
  // Lower a private copy. Warp, the scalar reference, SIMD, and the GLSL
  // source all retain the original arithmetic and register numbering.
  function displayPlan(source, original, registerCount) {
    const code = source.slice();
    const constants = new Map(original);
    const literals = new Map(Array.from(constants, ([v, id]) => [id, v]));
    const scales = new Map();
    for (let i = 0; i < code.length - 3; i += 5) {
      const op = ops[code[i]];
      const a = code[i + 2],
        b = code[i + 3];
      if ((op !== '*' && op !== '/') || literals.has(a) === literals.has(b)) continue;
      if (op === '/' && literals.has(a)) continue;
      const variable = literals.has(a) ? b : a;
      const factor = literals.get(variable === a ? b : a);
      // A constant denominator turns into a rounded reciprocal. Consolidate
      // adjacent constant factors without changing a shared intermediate.
      let scale = op === '/' ? Math.fround(1 / factor) : factor;
      const prior = scales.get(variable);
      if (prior) scale = Math.fround(prior.scale * scale);
      if (!Number.isFinite(scale) || scale === 0) continue;
      if (!constants.has(scale)) {
        if (registerCount >= maxRegisters) continue;
        constants.set(scale, registerCount++);
      }
      const operand = prior?.operand ?? variable;
      scales.set(code[i + 1], { operand, scale });
      code[i] = ops.indexOf('*');
      code[i + 2] = operand;
      code[i + 3] = constants.get(scale);
    }
    const program = schedule(code, 'comp');
    // Bit 31 identifies the software display profile to the Blood VM.
    program[0] |= 0x80000000;
    return { program, constants, registerCount };
  }

  function executable(code, constants, registerCount, stage, inputs, missingImages, external) {
    const noiseSlots = new Set();
    let levels = 0,
      branching = false;
    for (let i = 0; i < code.length - 3; i += 5) {
      const op = ops[code[i]];
      noise.requireTexture(code[i], noiseSlots, external);
      if (op === 'choose') branching = true;
      if (op.startsWith('GetBlur')) levels = Math.max(levels, Number(op.at(-1)));
    }
    const glsl = emitGL(code, constants);
    const reference = { program: schedule(code, stage), constants, registerCount };
    const display = stage === 'comp' ? displayPlan(code, constants, registerCount) : null;
    const locations = new WeakMap();
    function bind(gl, pipeline, vars, w, h) {
      if (!locations.has(pipeline))
        locations.set(
          pipeline,
          ['uMain', 'uBlur1', 'uBlur2', 'uBlur3', 'milkInputs[0]'].map((name) =>
            gl.getUniformLocation(pipeline, name)
          )
        );
      const [m, b, b2, b3, s] = locations.get(pipeline);
      gl.uniform1i(m, 0);
      gl.uniform1i(b, 1);
      gl.uniform1i(b2, 2);
      gl.uniform1i(b3, 3);
      gl.uniform1fv(s, inputs(vars, w, h));
      noise.bind(gl, pipeline, noiseSlots);
    }
    const instructions = (code.length - 3) / 5;
    const maxPixels = Math.min(capacity, Math.floor(40000000 / Math.max(1, instructions)));
    function render(vars, width, height, main, soft, coords) {
      return shade(reference, vars, width, height, main, soft, coords);
    }
    function renderDisplay(vars, width, height, main, soft) {
      return shade(display, vars, width, height, main, soft);
    }
    function shade(plan, vars, width, height, main, soft, coords) {
      const count = width * height;
      if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 1 ||
        height < 1 ||
        count > maxPixels
      )
        throw Error('Milk ' + stage + ' shader exceeds its pixel budget');
      const n = count * 4;
      function copy(target, src) {
        if (src == null) target.view.fill(0, 0, n);
        else {
          if (src.length !== n) throw Error('Expected RGBA shader input');
          target.view.set(src);
        }
      }
      copy(image, main);
      const bytes = n * Math.max(1, levels);
      if (soft == null) blur.view.fill(0, 0, bytes);
      else {
        if (soft.length < bytes || soft.length % n !== 0 || soft.length > 3 * n)
          throw Error('Expected RGBA blur planes');
        blur.view.set(soft.subarray(0, bytes));
      }
      if (coords) {
        if (stage !== 'warp' || coords.length !== count * 2)
          throw Error('Expected two coordinates per warp pixel');
        uv.view.set(coords);
      }
      regs.view.set(inputs(vars, width, height), 4);
      for (const [value, i] of plan.constants) regs.view[i] = value;
      program.view.set(plan.program);
      if (noiseSlots.size) noise.upload(noiseSlots);
      const run = noiseSlots.size ? wasm.mleko_shader_textures : wasm.mleko_shader;
      const done = run(
        program.ptr,
        plan.program.length,
        regs.ptr,
        plan.registerCount,
        width,
        height,
        image.ptr,
        n,
        blur.ptr,
        bytes,
        uv.ptr,
        coords ? count * 2 : 0,
        output.ptr,
        n,
        noise.atlas.ptr,
        noise.atlas.size
      );
      if (done !== count) throw Error('Blood rejected the ' + stage + ' shader program');
      return output.view.subarray(0, n);
    }
    // Texture reads in the specialized loop use only checked RGBA planes
    // in the instrument's linear memory. Other stages keep the scalar VM.
    let kernel = null;
    if (!branching && !noiseSlots.size && stage === 'comp' && instructions <= 256 && levels <= 1) {
      try {
        kernel = compileMilkSIMD(
          wasm,
          reference.program,
          constants,
          registerCount,
          values.length,
          ops,
          arity,
          planes
        );
      } catch (e) {
        if (!(e instanceof WebAssembly.CompileError || e instanceof WebAssembly.LinkError)) throw e;
      }
    }
    const scalable = Boolean(kernel?.scalable && wasm.mleko_milk_scale);
    const wide =
      kernel &&
      function (vars, w, h, main, soft, ow = w, oh = h) {
        if (
          !Number.isInteger(w) ||
          !Number.isInteger(h) ||
          w < 4 ||
          h < 1 ||
          w * h > wideLimit ||
          !Number.isInteger(ow) ||
          !Number.isInteger(oh) ||
          ow < w ||
          oh < h ||
          ow * oh > displayLimit ||
          (!scalable && (ow !== w || oh !== h))
        )
          throw Error('Invalid SIMD shader dimensions');
        const n = w * h * 4,
          bytes = ow * oh * 4;
        const scale = ow !== w || oh !== h;
        for (const src of [main, soft]) {
          if (
            !(src instanceof Uint8Array) ||
            src.buffer !== wasm.memory.buffer ||
            src.byteLength !== n ||
            [output, image, blur].some(
              (buf) => src.byteOffset < buf.ptr + bytes && src.byteOffset + n > buf.ptr
            )
          )
            throw Error('Expected separate RGBA planes in Blood memory');
        }
        regs.view.set(inputs(vars, w, h), 4);
        if (kernel.gamma && kernel.gamma !== gamma) {
          if (!wasm.mleko_shader_gamma(kernel.gamma, curve.ptr, curve.size))
            throw Error('Invalid display curve');
          gamma = kernel.gamma;
        }
        function plane(src, dst, active) {
          if (!active || !scale) return src.byteOffset;
          if (
            !wasm.mleko_milk_scale(
              w,
              h,
              ow,
              oh,
              src.byteOffset,
              n,
              dst.ptr,
              bytes,
              output.ptr,
              bytes
            )
          )
            throw Error('Blood rejected the texture dimensions');
          return dst.ptr;
        }
        const dirty =
          kernel !== previousKernel ||
          previousW !== w ||
          previousH !== h ||
          previousOW !== ow ||
          previousOH !== oh;
        kernel.run(
          ow,
          oh,
          regs.ptr,
          plane(main, image, kernel.main),
          plane(soft, blur, kernel.blur),
          output.ptr,
          curve.ptr,
          fields.ptr,
          dirty,
          0,
          oh
        );
        previousKernel = kernel;
        previousW = w;
        previousH = h;
        previousOW = ow;
        previousOH = oh;
        return output.view.subarray(0, bytes);
      };
    const parallel = scalable && {
      program: {
        module: kernel.module,
        planes: kernel.planes,
        gamma: kernel.gamma,
        main: kernel.main,
        blur: kernel.blur,
      },
      inputs,
    };
    return Object.freeze({
      glsl,
      bind,
      render,
      ...(display ? { renderDisplay } : {}),
      wide,
      scalable,
      parallel,
      maxPixels,
      instructions,
      levels,
      missingImages,
    });
  }

  return function compileShaders(preset, images) {
    const warp = preset.blocks.some((b) => b.name === 'warp');
    const comp =
      preset.blocks.some((b) => b.name === 'comp') ||
      (preset.properties?.['version.preset']?.value >= 200 &&
        preset.properties?.['version.composite']?.value !== 0);
    const layout = { warp, count: Number(warp) + Number(comp), external: noise.external(images) };
    function stage(name) {
      const byIndex = new Map();
      for (const row of preset.blocks) {
        if (row.name === name && !byIndex.has(row.index)) byIndex.set(row.index, row);
      }
      return compile(
        [...byIndex.values()].sort((a, b) => a.index - b.index),
        name,
        layout
      );
    }
    return { warp: stage('warp'), comp: stage('comp') };
  };
}
