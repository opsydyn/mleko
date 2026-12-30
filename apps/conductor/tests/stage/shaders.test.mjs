import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { milkCore } from '../../src/milk/core.mjs';
import { createMilkShaders } from '../../src/milk/shaders.mjs';

const read = (file) => readFileSync(new URL('../../' + file, import.meta.url));
const { instance } = await WebAssembly.instantiate(read('dist/mleko.wasm'), {});
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();
function reserve(Type, size) {
  const ptr = wasm.blood_alloc(size * Type.BYTES_PER_ELEMENT, 16) >>> 0;
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}
const compile = createMilkShaders(wasm, reserve);
const score = read('Ibiza.mleko').toString();
const ibiza = (text) => compile(milkCore.readScore(text).preset);
function fragment(body, name = 'comp') {
  return compile({
    blocks: [{ name, key: name + '_1', index: 1, text: '`shader_body {' + body + '}' }],
  })[name];
}

test('Blood executes the Ibiza composite from typed text and respects edits and q registers', () => {
  const { comp, warp } = ibiza(score);
  assert.equal(warp, null);
  assert.match(comp.glsl, /vec3 milkShader\(vec2 uv, vec2 uv_orig\)/);
  assert.match(comp.glsl, /texture\(uMain,/);
  assert.match(comp.glsl, /texture\(uBlur1,/);
  assert.doesNotMatch(comp.glsl, /sunColor|vignette|GetMain|shader_body/);
  const w = 128,
    h = 64;
  const sun = 4 * (26 * w + 64);
  const dark = comp.render({}, w, h).slice();
  assert.deepEqual([...dark.slice(0, 4)], [3, 3, 14, 255]);
  assert.ok(dark[sun] > 170 && dark[sun + 1] > 110 && dark[sun + 2] < 80);
  const hot = comp.render({ q1: 1.75, time: 7 }, w, h);
  assert.ok(hot[sun] > dark[sun] + 30);
  const custom = ibiza(score.replace(/ret = pow\(saturate\(color[^;]*;/, 'ret = float3(0,1,0);'));
  assert.deepEqual([...custom.comp.render({}, 1, 1)], [0, 255, 0, 255]);
  assert.deepEqual(comp.render({}, w, h), dark);
});

test('bilinear main and blur sampling, warp coordinates and dependent swizzles', () => {
  const main = Uint8Array.of(255, 0, 0, 255, 0, 0, 255, 255);
  const blur = Uint8Array.of(0, 128, 0, 255, 0, 128, 0, 255);
  const coords = Float32Array.of(2, 0.5, 0.5, 0.5);
  const warp = fragment('ret=GetMain(uv);ret.g=uv_orig.x;', 'warp');
  const warped = warp.render({}, 2, 1, main, blur, coords);
  assert.deepEqual([...warped], [0, 64, 255, 255, 128, 191, 128, 255]);
  const comp = fragment('ret=tex2D(sampler_main,uv).rgb;ret.rb=ret.br;ret.g=GetBlur1(uv).g;');
  assert.deepEqual(
    [...comp.render({}, 2, 1, warped, blur)],
    [255, 128, 0, 255, 128, 128, 128, 255]
  );
  assert.throws(() => comp.render({}, 2, 1, main, blur, coords), /warp/);
  assert.throws(() => warp.render({}, 2, 1, main, blur, coords.subarray(0, 2)), /coordinates/);
  assert.throws(() => warp.render({}, 2, 1, main.subarray(0, 4)), /RGBA/);
});

test('invariant, row and pixel calculations keep frame lifetimes and transformed UVs', () => {
  const shader = fragment('float bias=0.25*q32;float2 xy=uv.yx*0.5;ret=float3(xy,bias);');
  assert.deepEqual(
    [...shader.render({ q32: 1 }, 2, 2)],
    [32, 32, 64, 255, 32, 96, 64, 255, 96, 32, 64, 255, 96, 96, 64, 255]
  );
  assert.equal(shader.render({ q32: 2 }, 2, 2)[2], 128);
  const warp = fragment('ret=float3(uv.y,uv.x,uv_orig.y);', 'warp');
  assert.deepEqual(
    [...warp.render({}, 2, 1, null, null, [0, 1, 1, 0])],
    [255, 0, 128, 255, 0, 255, 128, 255]
  );
});

test('scalar, vector and intrinsic semantics include fragment-centred sampling', () => {
  const check = (code, rgb) =>
    assert.deepEqual([...fragment(code).render({}, 1, 1)], [...rgb, 255]);
  check('ret=sin(float3(0,0,0))+float3(uv,texsize.z);', [128, 128, 255]);
  check('float2 a = float2(3,4); ret=float3(normalize(a),length(a)*.1);', [153, 204, 128]);
  check('ret=float3(lerp(.25,.75,.5),1.-2.*.5,frac(-1.25));', [128, 0, 191]);
  check('ret=float3(dot(float2(0,1),uv),sqrt(.25),smoothstep(0,1,.5));', [128, 128, 128]);
  check('ret=float3(step(1,1),1.-abs(sign(-.1)),saturate(2));', [255, 0, 255]);
  check('ret=GetMain(float2(1./0.,0./0.));', [0, 0, 0]);
});

test('malformed, unsupported and excessive programs fail before dispatch with line diagnostics', () => {
  const bad = score.replace('float2 p = uv;', 'float2 p = stolen();');
  const at = bad.indexOf('float2 p = stolen');
  assert.throws(
    () => ibiza(bad),
    (err) => /comp_4/.test(err.message) && Math.abs(err.offset - at) <= 4
  );
  for (const body of [
    'ret=window.alert(1);',
    'ret=*(1,1);',
    'float3 a;',
    'while(1){}',
    'ret=foo(1);',
    'ret=uv.xyz;',
    'ret.rr=uv;',
    'ret=1e999;',
    'ret=float3(1,2);',
    'ret=tex2D(sampler_foreign,uv);',
    'ret=1;} void main(){',
    '/*',
    'ret=' + '('.repeat(50) + '1' + ')'.repeat(50) + ';',
    'ret=GetMain(uv);'.repeat(17),
    'ret+=.5;'.repeat(257),
    ';'.repeat(8193),
  ])
    assert.throws(() => fragment(body), /Milk comp/);
  const c = ibiza(score).comp;
  assert.throws(() => c.render({}, c.maxPixels + 1, 1), /pixel budget/);
  assert.throws(() => c.render({}, 0, 1), /pixel budget/);
});

test('numbered stages sort by index and keep the first duplicate without evaluating comments', () => {
  const sh = compile({
    blocks: [
      { name: 'comp', key: 'comp_4', index: 4, text: '`ret=0.25;}' },
      { name: 'comp', key: 'comp_1', index: 1, text: '`shader_body { /*' },
      { name: 'comp', key: 'comp_2', index: 2, text: '`#include JS */ // ret = GetMain(uv);' },
      { name: 'comp', key: 'comp_4', index: 4, text: '`invalid' },
    ],
  });
  assert.equal(sh.comp.instructions, 0);
  assert.deepEqual([...sh.comp.render({}, 1, 1)], [64, 64, 64, 255]);
});

test('Blood rejects corrupted opcode, range, sample register and schedule offsets', () => {
  const code = reserve(Uint32Array, 10),
    regs = reserve(Float32Array, 10),
    copy = reserve(Uint8Array, 12);
  for (const words of [
    [0, 0, 29, 4, 0, 1, 2, 4, 4, 4],
    [0, 0, 0, 4, 10, 1, 2, 4, 4, 4],
    [0, 0, 24, 7, 0, 1, 2, 4, 4, 4],
    [0, 3, 24, 4, 0, 1, 2, 4, 4, 4],
  ]) {
    code.view.set(words);
    assert.equal(
      wasm.mleko_shader(
        code.ptr,
        10,
        regs.ptr,
        10,
        1,
        1,
        copy.ptr,
        4,
        copy.ptr + 4,
        4,
        0,
        0,
        copy.ptr + 8,
        4
      ),
      0
    );
  }
});

test('point and filtered main samplers cross seams and clamp independently', () => {
  const main = Uint8Array.of(255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255);
  function sample(mode, coord) {
    const shader = fragment('ret=tex2D(sampler_' + mode + '_main,float2(' + coord + ')).rgb;');
    return [...shader.render({}, 2, 2, main).slice(0, 3)];
  }
  assert.deepEqual(sample('pc', '-0.25,1.25'), [0, 0, 255]);
  assert.deepEqual(sample('pw', '-0.25,1.25'), [0, 255, 0]);
  assert.deepEqual(sample('pc', '0.5,0.5'), [255, 255, 255]);
  assert.deepEqual(sample('fc', '0.5,0.5'), [128, 128, 128]);
  assert.deepEqual(sample('fc', '1.0,1.0'), [255, 255, 255]);
  assert.deepEqual(sample('fw', '1.0,1.0'), [128, 128, 128]);
  assert.deepEqual(sample('fw', '-0.125,0.25'), [64, 191, 0]);
  const all = fragment(
    'float2 p=float2(-0.25,0.25); ret=float3(tex2D(sampler_pc_main,p).r,tex2D(sampler_pw_main,p).g,tex2D(sampler_fw_main,p).b);'
  );
  assert.match(all.glsl, /texelFetch/);
  assert.deepEqual([...all.render({}, 2, 2, main).slice(0, 3)], [255, 255, 0]);
  const read = fragment(
    'float3 p=float3(uv, 0.125); float2 colour=GetPixel(p); ret=float3(colour,0.5);'
  );
  assert.deepEqual([...read.render({}, 2, 2, main).slice(0, 4)], [255, 0, 128, 255]);
});

test('SIMD Ibiza matches the scalar Blood VM across time, audio, dimensions and shader edits', () => {
  const { comp } = ibiza(score);
  const edited = ibiza(score.replace('0.240, 0.052, 0.285', '0.004, 0.482, 0.506')).comp;
  assert.equal(typeof comp.wide, 'function');
  assert.equal(typeof edited.wide, 'function');
  // Allocate both planes before borrowing views. Growing the Wasm heap detaches old views.
  const size = 4 * 313 * 141;
  const image = reserve(Uint8Array, size);
  const blur = reserve(Uint8Array, size);
  for (const [w, h, time] of [
    [4, 1, 0],
    [5, 9, 0.125],
    [62, 33, 2.5],
    [127, 71, 7.3],
    [128, 64, 21],
    [313, 141, 27.8],
  ]) {
    const n = w * h * 4;
    const main = image.view.subarray(0, n);
    const soft = blur.view.subarray(0, n);
    for (let i = 0; i < n; i++) {
      main[i] = i % 4 === 3 ? 255 : (i * 73 + w) % 161;
      soft[i] = i % 4 === 3 ? 255 : (i * 59 + h) % 127;
    }
    const vars = { time, q1: time / 19, q2: 1.1, q3: 0.7, q4: 0.34 };
    // Each draw borrows a reusable output surface. Copy before drawing again.
    const compare = (program) => {
      const expected = program.render(vars, w, h, main, soft).slice();
      const actual = program.wide(vars, w, h, main, soft).slice();
      assert.equal(actual.length, n);
      for (let i = 0; i < n; i++) {
        if (Math.abs(actual[i] - expected[i]) > 1)
          assert.fail(`${w}×${h} at ${time}s, byte ${i}: ${actual[i]} vs ${expected[i]}`);
      }
      return actual;
    };
    const original = compare(comp);
    if (w === 127) {
      const teal = compare(edited);
      assert.notDeepEqual(teal, original);
      assert.deepEqual(compare(comp), original);
    }
  }
});

test('SIMD handles the live pixel budget and rejects invalid geometry or input planes', () => {
  const { comp } = ibiza(score);
  const bytes = 4 * 1000 * 335;
  const image = reserve(Uint8Array, bytes);
  const blur = reserve(Uint8Array, bytes);
  const main = image.view;
  const soft = blur.view;
  main.fill(0);
  soft.fill(0);
  const rgba = comp.wide({}, 1000, 335, main, soft);
  assert.equal(rgba.length, bytes);
  assert.equal(rgba.at(-1), 255);
  const exact = main.subarray(0, 16);
  const other = soft.subarray(0, 16);
  assert.throws(() => comp.wide({}, 3, 1, exact.subarray(0, 12), other.subarray(0, 12)));
  assert.throws(() => comp.wide({}, 4, 0, exact, other));
  assert.throws(() => comp.wide({}, 1000, 336, main, soft));
  assert.throws(() => comp.wide({}, 4, 1, main.subarray(0, 15), other));
  assert.throws(() => comp.wide({}, 4, 1, exact, soft.subarray(0, 17)));
  assert.throws(() => comp.wide({}, 4, 1, exact.slice(), other));
  assert.throws(() => comp.wide({}, 4, 1, exact, other.slice()));
});

test('warp, dependent sampling and extra blur levels retain the scalar shader path', () => {
  for (const program of [
    fragment('ret=GetMain(uv);', 'warp'),
    fragment('ret=GetMain(uv+float2(0.1,0.2));'),
    fragment('ret=GetBlur1(uv.yx);'),
    fragment('ret=GetBlur2(uv);'),
    fragment('ret=GetBlur3(uv);'),
  ]) {
    assert.equal(program.wide, null);
    assert.deepEqual([...program.render({}, 1, 1)], [0, 0, 0, 255]);
  }
});

test('SIMD intrinsics and texture gamma track uniform changes and restore prior frames', () => {
  const w = 43,
    h = 21,
    size = 4 * w * h;
  const image = reserve(Uint8Array, size);
  const blur = reserve(Uint8Array, size);
  const main = image.view,
    soft = blur.view;
  for (let i = 0; i < size; i++) {
    main[i] = (i * 73 + 19) % 256;
    soft[i] = (i * 51 + 7) % 256;
  }

  const initial = { time: 0.25, q1: 0.3, q32: 0.8 };
  // Run the oracle first so scalar draws cannot refresh uniforms between SIMD draws.
  function compare(draws) {
    const expected = draws.map(([shader, vars]) => shader.render(vars, w, h, main, soft).slice());
    return draws.map(([shader, vars], index) => {
      assert.equal(typeof shader.wide, 'function');
      const actual = shader.wide(vars, w, h, main, soft).slice();
      assert.equal(actual.length, size);
      for (let i = 0; i < size; i++) {
        if (Math.abs(actual[i] - expected[index][i]) > 1)
          assert.fail(`draw ${index}, byte ${i}: ${actual[i]} vs ${expected[index][i]}`);
      }
      return actual;
    });
  }

  for (const body of [
    'float2 p=(uv.yx-0.5)*29.-time;ret=float3(.5+.5*sin(p.x),.5+.5*cos(p.y),exp(-q1*abs(p.y)));',
    'float x=uv.x*2.-1.;ret=float3(.5+.5*pow(x,3),pow(x,8)*q32,pow(uv.y,1.3+time));',
    'float x=uv.x-.5;ret=float3(.5+.5*sign(x),clamp(x+q1,.15,.85),frac(x*5.-time));',
    'ret=float3(step(.5,uv.x),smoothstep(.1,q32,uv.y),frac(sin(uv.x*10.)*.4+time));',
  ]) {
    const shader = fragment(body);
    const [first, later, changed, restored] = compare([
      [shader, initial],
      [shader, { ...initial, time: 1.7 }],
      [shader, { time: 1.7, q1: 0.85, q32: 0.35 }],
      [shader, initial],
    ]);
    assert.notDeepEqual(later, first);
    assert.notDeepEqual(changed, later);
    assert.deepEqual(restored, first);
  }

  const grade = (gamma) =>
    fragment(
      'float3 c=lerp(GetMain(uv).bgr,GetBlur1(uv).grb,q1);ret=pow(saturate(c),' + gamma + ');'
    );
  const bright = grade(0.82),
    dark = grade(2.2);
  const [first, edited, restored] = compare([
    [bright, initial],
    [dark, initial],
    [bright, initial],
  ]);
  assert.notDeepEqual(edited, first);
  assert.deepEqual(restored, first);
});

test('HD stage preserves feedback texsize, resamples both planes and invalidates static fields', () => {
  const shader = fragment(
    'float x=sin(uv.x*texsize.x);ret=float3(GetMain(uv).r,GetBlur1(uv).b,.5+.3*x+time);'
  );
  const storage = reserve(Uint8Array, 256);
  const a = storage.view;
  function sample(w, ow, h = 2) {
    const src = a.subarray(0, w * h * 4);
    const blur = a.subarray(128, 128 + w * h * 4);
    for (let i = 0; i < w * h; i++) {
      src[i * 4] = (i % w) * 40;
      blur[i * 4 + 2] = 240 - (i % w) * 40;
    }
    const result = shader.wide({ time: 0.1 }, w, h, src, blur, ow, h * 2).slice();
    assert.equal(result.length, ow * h * 8);
    for (let i = 0; i < ow; i++) {
      const red = Math.max(0, Math.min(w - 1, ((i + 0.5) * w) / ow - 0.5)) * 40;
      assert.ok(Math.abs(result[4 * i] - red) <= 1);
      assert.ok(Math.abs(result[4 * i + 1] - (240 - red)) <= 1);
      assert.ok(
        Math.abs(result[4 * i + 2] - 255 * (0.6 + 0.3 * Math.sin(((i + 0.5) * w) / ow))) <= 1
      );
      assert.equal(result[4 * i + 3], 255);
    }
    return result;
  }
  const first = sample(4, 9);
  assert.deepEqual(sample(4, 9), first);
  sample(6, 9);
  sample(6, 11);
  assert.deepEqual(sample(4, 9), first);
  assert.throws(() => sample(6, 5));
  assert.throws(() => sample(4, 1 << 20));
  assert.equal(fragment('ret=tex2D(sampler_pw_main,uv);').scalable, false);
  assert.equal(fragment('ret=sin(uv.x);' + 'ret=sin(ret);'.repeat(7)).wide, null);
});
