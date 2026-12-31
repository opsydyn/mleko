// The normal suite runs a short deterministic sample. For a longer local run:
// MLEKO_SHADER_SWEEPS=1024 node tests/milk-differential.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkShaders } from '../../src/milk/shaders.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const { instance } = await WebAssembly.instantiate(read('dist/mleko.wasm'));
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();

function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
  assert.ok(ptr);
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}

const compile = createMilkShaders(wasm, reserve);
const arena = reserve(Uint8Array, 8 * 335000);
function planes(w, h) {
  const n = 4 * w * h;
  return [arena.view.subarray(0, n), arena.view.subarray(n, 2 * n)];
}
function fragment(body, name = 'comp') {
  return compile({
    blocks: [{ name, index: 1, key: name + '_1', text: 'shader_body {' + body + '}' }],
  })[name];
}

test('direct sampling retains exact texel centres, including the extra blur planes', () => {
  const w = 257,
    h = 11;
  const [main, soft] = planes(w, h);
  for (let i = 0; i < main.length; i++) {
    main[i] = (i >> 2) % 256;
    soft[i] = 255 - main[i];
  }
  // 11 * f32((y+.5)/11) is inexact in row 6. A spurious blend before
  // frac() used to turn exact byte values into nearly white pixels.
  for (const sample of [
    'GetMain(uv)',
    'GetBlur1(uv)',
    'tex2D(sampler_fw_main,uv).rgb',
    'tex2D(sampler_pw_main,uv).rgb',
    'tex2D(sampler_pc_main,uv).rgb',
  ]) {
    const c = fragment('ret=frac(' + sample + '*255.);');
    const exact = c.render({}, w, h, main, soft).slice();
    assert.ok(
      exact.every((v, i) => v === (i % 4 === 3 ? 255 : 0)),
      sample
    );
    assert.deepEqual(c.wide({}, w, h, main, soft), exact, sample);
  }
  const bytes = main.length;
  const blur = new Uint8Array(3 * bytes);
  blur.set(main);
  blur.set(soft, bytes);
  blur.set(main, 2 * bytes);
  const c = fragment('ret=float3(GetBlur1(uv).r,GetBlur2(uv).g,GetBlur3(uv).b);');
  const rgba = c.render({}, w, h, main, blur);
  for (let i = 0; i < bytes; i += 4) {
    assert.equal(rgba[i], main[i]);
    assert.equal(rgba[i + 1], soft[i + 1]);
    assert.equal(rgba[i + 2], main[i + 2]);
  }
  // Explicit warp coordinates still require actual filtered sampling.
  const warp = fragment('ret=GetMain(uv);', 'warp');
  const texture = Uint8Array.of(0, 0, 0, 255, 255, 255, 255, 255);
  const xy = Float32Array.of(0.5, 0.5, 0.25, 0.5);
  assert.deepEqual(
    [...warp.render({}, 2, 1, texture, null, xy)],
    [128, 128, 128, 255, 0, 0, 0, 255]
  );
});

test('SIMD keeps scalar boundaries for singularities, tiny phases and hard cuts', () => {
  const w = 257,
    h = 11;
  const [main, soft] = planes(w, h);
  for (let i = 0; i < main.length; i++) {
    main[i] = (i >> 2) % 256;
    soft[i] = 255 - main[i];
  }
  for (const body of [
    'float x=0/0;ret=float3(min(x,.5),max(x,.5),step(x,.5));',
    'float x=0/0;ret=float3(min(.5,x),max(.5,x),step(.5,x));',
    'float x=0/0;ret=float3(clamp(x,.3,.5),clamp(.3,x,.5),clamp(.3,.4,x));',
    'ret=float3(step(0,sin(uv.x*6.283185307)),step(0,cos(uv.x*3.14159265)),step(1,cos(uv.x-.5)));',
    'float x=sin(uv.x*6.283185307);ret=float3(frac(x),ceil(x),.5+.5*sign(x));',
    'ret=sin((uv.x-.5)*1e-8)*1e8;',
    'ret=step(GetMain(uv),7/255);',
    'ret=frac(pow(uv.x,9)*20000.);',
    'ret=frac(exp(uv.y)*10000.);',
  ]) {
    const c = fragment(body);
    const expected = c.render({}, w, h, main, soft).slice();
    assert.deepEqual(c.wide({}, w, h, main, soft), expected, body);
    assert.deepEqual(c.wide({}, w, h, main, soft), expected, body);
  }
});

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
}

// Expressions consume different mixtures of fixed, row-only and dynamic
// dependencies, with bounded ranges for the continuous math operations.
function generate(rng) {
  const pick = (a) => a[rng() % a.length];
  const argument = () =>
    pick([
      'a.r',
      'a.g',
      'b.g',
      'b.b',
      'uv.x',
      'uv.y',
      'texsize.z',
      'aspect.y',
      'rad',
      'q1',
      'q' + (1 + (rng() % 32)),
      'bass_att',
      'treb',
      'mid_att',
      'spark',
      'mist',
    ]);
  const expression = (depth) => {
    if (!depth) return argument();
    const x = expression(depth - 1),
      y = argument();
    return pick([
      '.5+.5*sin((' + x + ')*' + (1 + (rng() % 3200)) + '+time)',
      '.5+.5*cos((' + x + ')*9.1+' + y + ')',
      'smoothstep(.05,.95,' + x + ')',
      'saturate((' + x + ')*.75+' + y + '*.25)',
      'frac((' + x + ')*7.)',
      'step(' + y + ',' + x + ')',
      'sqrt(abs(' + x + '))',
      'lerp(' + x + ',' + y + ',q2)',
      'clamp(' + x + ',.1,.8)',
      'min(' + x + ',' + y + ')',
      'max(' + x + ',' + y + ')',
      'abs((' + x + ')-' + y + ')',
      'pow(saturate(' + x + '),' + (1 + (rng() % 16)) + ')',
      'exp(-abs(' + x + '))',
      'atan2(' + x + ',' + y + ')*.3',
      'log(1+abs(' + x + '))',
      'rsqrt(1+abs(' + x + '))',
      'tan(saturate(' + x + ')*.7)',
      'sign((' + x + ')-' + y + ')',
    ]);
  };
  const gamma = pick(['.75', '.94', '1.1', '2.2', '4']);
  const rgb = Array.from({ length: 3 }, () => expression(2));
  const result = rng() % 3 ? 'color' : 'pow(saturate(color),' + gamma + ')';
  return (
    'float3 a=GetMain(uv);float3 b=GetBlur1(uv).gbr;' +
    'float spark=.5+.5*sin(uv.x*texsize.x+uv.y*13.);float mist=exp(-uv.x*aspect.x);' +
    'float3 color=float3(' +
    rgb.join(',') +
    ');ret=' +
    result +
    ';'
  );
}

test('seeded composite sweep compares cold and warm SIMD to Blood across state changes', (t) => {
  const count = Number(process.env.MLEKO_SHADER_SWEEPS ?? 64);
  assert.ok(Number.isInteger(count) && count >= 1);
  const seed = 0x1870a;
  const rng = random(seed);
  const stats = {
    seed,
    generated: count,
    programs: 0,
    cold: 0,
    warm: 0,
    pixels: 0,
    changedChannels: 0,
    maxRGB: 0,
  };
  let sum = 0;
  function compare(c, label, w, h, vars, main, soft, kind) {
    const expected = c.render(vars, w, h, main, soft).slice();
    const result = c.wide(vars, w, h, main, soft);
    assert.equal(result.length, expected.length);
    stats[kind]++;
    stats.pixels += w * h;
    for (let i = 0; i < result.length; i++) {
      if (result[i] === expected[i]) continue;
      const delta = Math.abs(result[i] - expected[i]);
      if (i % 4 === 3 || delta > 1)
        assert.fail(
          label +
            ' ' +
            w +
            'x' +
            h +
            ' ' +
            kind +
            ' frame ' +
            vars.frame +
            ' byte ' +
            i +
            ' ' +
            result[i] +
            ' vs ' +
            expected[i]
        );
      sum += delta;
      stats.changedChannels++;
      stats.maxRGB = Math.max(stats.maxRGB, delta);
    }
    return result;
  }
  function check(c, label, sizes) {
    assert.equal(typeof c.wide, 'function', label);
    stats.programs++;
    for (const [w, h] of sizes) {
      const [main, soft] = planes(w, h);
      const signal = (frame) => {
        const vars = { frame, time: frame / 30, fps: 30 };
        for (const key of [
          'bass',
          'mid',
          'treb',
          'bass_att',
          'mid_att',
          'treb_att',
          ...Array.from({ length: 32 }, (_, i) => 'q' + (i + 1)),
        ])
          vars[key] = rng() / 4294967296;
        return vars;
      };
      const a = signal(0),
        b = signal(223);
      const original = random(rng());
      for (let i = 0; i < main.length; i++) {
        main[i] = original() >>> 24;
        soft[i] = original() >>> 24;
      }
      const first = compare(c, label, w, h, a, main, soft, 'cold').slice();
      compare(c, label, w, h, b, main, soft, 'warm');
      compare(c, label, w, h, b, soft, main, 'warm');
      const restored = compare(c, label, w, h, a, main, soft, 'warm');
      assert.deepEqual(restored, first, label + ' failed to restore');
    }
  }
  const ibiza = compile(milkCore.readScore(read('Ibiza.mleko').toString()).preset).comp;
  check(ibiza, 'Ibiza', [
    [4, 1],
    [9, 9],
    [61, 37],
    [257, 11],
    [576, 324],
  ]);
  for (const source of [
    'ret=float3(ang*.13,rad,lum(GetMain(uv)));',
    'float a=(uv.x-.5)*50000;ret=float3(.5+.5*sin(a),.5+.5*cos(a),exp(a));',
    'ret=float3(exp(-uv.x*200.),sin(uv.y*1e9),cos(uv.x*1e6));',
    'ret=float3(q32,bass,mid)*GetMain(uv).bgr+GetBlur1(uv)*treb_att;',
    'float a=sin(uv.x*40);float b=cos(uv.x*200);float c=exp(-uv.x*2);' +
      'float d=sin(uv.x*9);float e=cos(uv.x*3);float f=sin(uv.x*6);' +
      'ret=float3(a*q1+b*q2,c*q3+d*q4,e*q5+f*q6);',
  ])
    check(fragment(source), source, [
      [37, 21],
      [128, 48],
    ]);
  for (let i = 0; i < count; i++) {
    const source = generate(rng);
    check(fragment(source), 'case ' + i + ' ' + source, [
      [4 + (i % 4), 1 + (i % 3)],
      [31, 17],
      [64, 29],
    ]);
  }
  stats.meanAbsRGB = sum / (3 * stats.pixels);
  t.diagnostic(JSON.stringify(stats));
});

test('literal powers preserve sign, variable powers and shader roots use the 4.1.8 absolute domain', () => {
  const [main, soft] = planes(640, 1);
  const c = fragment('float v=uv.x-0.5;ret=float3(pow(v,1),pow(v,1.0),pow(v,q1))+0.5;');
  const expected = c.render({ q1: 1 }, 640, 1, main, soft).slice();
  assert.deepEqual([...expected.slice(4 * 80, 4 * 80 + 3)], [32, 32, 223]);
  // The main WebGPU probe returns 192 here. At this stage the pixel
  // centre maps to 480.5 / 640 * 255 = 191.449, rounded to 191.
  assert.deepEqual([...expected.slice(4 * 480, 4 * 480 + 3)], [191, 191, 191]);
  assert.deepEqual(c.wide({ q1: 1 }, 640, 1, main, soft), expected);
  assert.equal(c.glsl.match(/pow\(/g).length, 1);
  assert.match(c.glsl, /abs\(/);
  for (const [code, rgba] of [
    ['ret=float3(sqrt(-.25),pow(-.5,3),.25*rsqrt(-.25));', [128, 32, 128, 255]],
    ['float e=1;ret=float3(-log(-.5),pow(-.5,e),pow(-.5,0));', [177, 128, 255, 255]],
  ]) {
    const program = fragment(code);
    assert.deepEqual([...program.render({}, 1, 1)], rgba);
    const [image, blur] = planes(4, 1);
    assert.deepEqual([...program.wide({}, 4, 1, image, blur).slice(0, 4)], rgba);
  }
});

test('nested oscillators retain phase after high-frequency modulation', () => {
  const c = fragment('float a=exp(-uv.x*aspect.x);ret=.5+.5*sin((.5+.5*sin(a*565))*1128);');
  const [main, soft] = planes(5, 1);
  const exact = c.render({}, 5, 1, main, soft).slice();
  assert.deepEqual(c.wide({}, 5, 1, main, soft), exact);
});

test('RGBA8 sampling retains the WebGL reciprocal when fractional math magnifies rounding', () => {
  const w = 256;
  const [main, soft] = planes(w, 1);
  const c = fragment('ret=frac(GetBlur1(uv)*20.*524288.);');
  for (let x = 0; x < w; x++) soft.fill(x, 4 * x, 4 * x + 4);
  const scalar = c.render({}, w, 1, main, soft).slice();
  assert.deepEqual(c.wide({}, w, 1, main, soft), scalar);
  for (let x = 0; x < w; x++) {
    const t = Math.fround(Math.fround(x * Math.fround(1 / 255)) * 20) * 524288;
    assert.equal(scalar[4 * x], Math.round((t - Math.floor(t)) * 255));
  }
});

test('dynamic column reuse preserves trig boundaries, including short strips and odd widths', () => {
  // x-only outputs change every frame. Combine them with both y and
  // image samples. A one-row band cannot hold all the cached columns.
  const source =
    'float u=uv.x*116.31+time;float v=u+uv.y*261.0;' +
    'ret=frac(float3(sin(u)+uv.y,cos(u)+GetMain(uv).b,sin(v)-cos(v))*65536.);';
  const c = fragment(source);
  assert.ok(c.parallel.program.planes > 0);
  for (const [w, h] of [
    [4, 1],
    [9, 1],
    [39, 2],
    [97, 25],
    [192, 108],
    [301, 37],
  ]) {
    const [main, soft] = planes(w, h);
    for (let i = 0; i < main.length; i++) main[i] = i % 251;
    for (const time of [0, -180, 564.774, -8180, 8180, 1e5, 0]) {
      const expected = c.render({ time }, w, h, main, soft).slice();
      assert.deepEqual(c.wide({ time }, w, h, main, soft), expected, w + 'x' + h + ' at ' + time);
    }
  }
});
