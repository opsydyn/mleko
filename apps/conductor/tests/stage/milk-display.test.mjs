import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMilkShaders } from '../../src/milk/shaders.mjs';

const source = readFileSync(new URL('../../dist/mleko.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(source);
const wasm = instance.exports;
wasm.__wasm_call_ctors?.();
function reserve(Type, size) {
  const ptr = wasm.blood_alloc(Type.BYTES_PER_ELEMENT * size, 16);
  return {
    ptr,
    size,
    get view() {
      return new Type(wasm.memory.buffer, ptr, size);
    },
  };
}
const compile = createMilkShaders(wasm, reserve);
function block(name, text) {
  return { name, index: 1, key: name + '_1', offset: 17, text: '`' + text };
}
function shader(text) {
  return compile({ blocks: [block('comp', text)] }).comp;
}
function fragment(body) {
  return shader('shader_body {' + body + '}');
}

// Digest the actual RGBA8 bytes. Expected values are from a fresh WebGL2
// render in Chromium 156 on SwiftShader, read back in top-to-bottom order.
function checkDisplay(body, captures) {
  const shader = fragment(body);
  for (const [w, h, hash] of captures) {
    const pixels = shader.renderDisplay({}, w, h);
    assert.equal(createHash('sha256').update(pixels).digest('hex'), hash, w + ' × ' + h);
  }
}

test('display trig matches WebGL across signs, periods and odd viewport sizes', () => {
  checkDisplay('float x=(uv.x-.5)*47.;ret=frac(float3(sin(x),cos(x),tan(x))*131072.);', [
    [192, 108, '769a383ae7a927e794459de48cc6a44c44bd1155971bec676e5dcdac957dff7a'],
    [137, 113, '7888df14db0dfad8d5a841e539d3d3f938ca9643007536ed4d7670e0374284b3'],
  ]);
});

test('literal products and reciprocal denominators follow WebGL with amplified fractions', () => {
  checkDisplay(
    'float2 p=uv-.5;float v=p.x*3.1*5.4;ret=frac(float3(v,p.y/7.19,atan2(p.y,p.x))*16384.);',
    [
      [192, 108, 'f3870f8ef6384b8956667bdeb4eccb894f6c8f5610c51f56e90e21fbdaaabd9f'],
      [137, 113, 'c033615a8029e7257c04b6b84903b6ca631c5444d51e71eb2b66d5efc7d7d1b6'],
    ]
  );
  checkDisplay('float x=uv.x*20.*1.58;ret=frac(float3(sin(x),cos(x),tan(x))*524288.);', [
    [192, 108, '9f1ca96994a874ab98209e35c10de292028f30bf2e47216a3b08a4d78ebb343e'],
  ]);
});

test('polar angle and radius match across the axes and octants', () => {
  checkDisplay(
    'ret=float3(floor(frac(rad*131072)*256),floor(frac(ang*16384)*256),floor(frac(rad*512)*256))/255;',
    [
      [192, 108, '93a7faf5c08b521b7772a47161240b42850965e9ce91504b948b8d26298aca59'],
      [137, 113, '3b6cf94f6547f8746214d40936481c5f9aad863241f254cc7d118461c616c111'],
      [96, 172, 'b6ce8e93c090bc28942f5f699fb4d15db8aeb0d75a3fbb553f4eda643c8c3ce4'],
    ]
  );
});

test('the display profile leaves reference math, warp, and emitted GLSL intact', () => {
  const text = 'shader_body {float x=uv.x*3.1*5.4; ret=frac(float3(x,cos(x),sin(x))*524288.);}';
  const { comp, warp } = compile({ blocks: [block('comp', text), block('warp', text)] });
  const reference = comp.render({}, 192, 1).slice();
  assert.notDeepEqual(comp.renderDisplay({}, 192, 1), reference);
  assert.deepEqual(comp.render({}, 192, 1), reference);
  assert.deepEqual(warp.render({}, 192, 1), reference);
  assert.equal(warp.renderDisplay, undefined);
  assert.match(comp.glsl, /cos\(/);
  assert.match(comp.glsl, /sin\(/);
  assert.throws(() => comp.renderDisplay({}, comp.maxPixels + 1, 1), /pixel budget/);
});

test('display row marker never permits invalid schedule boundaries', () => {
  const code = reserve(Uint32Array, 10),
    regs = reserve(Float32Array, 8),
    bytes = reserve(Uint8Array, 12);
  for (const [row, col, expected] of [
    [0, 0, 1],
    [1, 5, 0],
    [5, 0, 0],
    [10, 10, 0],
    [0x40000000, 0, 0],
  ]) {
    code.view.set([0x80000000 + row, col, 13, 4, 0, 0, 0, 4, 4, 4]);
    const n = wasm.mleko_shader(
      code.ptr,
      code.size,
      regs.ptr,
      regs.size,
      1,
      1,
      bytes.ptr,
      4,
      bytes.ptr + 4,
      4,
      0,
      0,
      bytes.ptr + 8,
      4
    );
    assert.equal(n, expected);
  }
});

test('alternate scale chains preserve shared intermediate values and either product order', () => {
  checkDisplay('float a=uv.x*9.;float other=a*.44;ret=frac(float3(a,other,a*1.17)*131072.);', [
    [256, 144, 'cd3e0bf2d520fb461d88ad07c65f4b1867bb2e7e1d0359016102f92b0c4660b4'],
  ]);
  checkDisplay(
    'float y=uv.y*8.01;float other=.96*y;ret=frac(float3(tan(other),tan(y),tan(other*3.2))*65536.);',
    [[96, 172, '1b5f62a76b27074f1f4d31e9e5430448ec74e9d9c5309a94ed45319565532e02']]
  );
});

test('two-axis filtered noise retains the WebGL interpolation order across fractional wraps', () => {
  checkDisplay(
    'float3 left=tex2D(sampler_noise_lq,uv-float2(texsize.z,0)).xyz;' +
      'float3 here=tex2D(sampler_noise_lq,uv).xyz;' +
      'ret=frac(float3(left.x,here.y,here.z)*255*8);',
    [[192, 108, '5c55d97eb2e4a3c7cb785ce00286b5bd37db006cceec31be2107cdfb7a48e00b']]
  );
});

test('linear display reads reproduce rounded texel positions without changing point reads', () => {
  const w = 192,
    h = 108,
    f = Math.fround;
  const main = Uint8Array.from({ length: 4 * w * h }, (_, i) => (((i >> 2) * 13) ^ (i >> 9)) & 255);
  const c = fragment(
    'ret=frac(float3(GetMain(uv).r,GetBlur1(uv).r,tex2D(sampler_pc_main,uv).r)*65280.);'
  );
  const plane = c.renderDisplay({}, w, h, main, main);
  const byte = (v) => {
    const x = f(f(v * f(1 / 255)) * 65280);
    return Math.round((x - Math.floor(x)) * 255);
  };
  let different = 0;
  for (let y = 0; y < h; y++) {
    const t = f(f((y + 0.5) / h) * h) - 0.5;
    const i = Math.floor(t);
    for (let x = 0; x < w; x++) {
      const lo = main[4 * (i * w + x)],
        hi = main[4 * (Math.min(h - 1, i + 1) * w + x)];
      const linear = byte(f(lo + f((hi - lo) * (t - i))));
      const j = 4 * (y * w + x);
      assert.equal(plane[j], linear);
      assert.equal(plane[j + 1], linear);
      assert.equal(plane[j + 2], byte(main[j]));
      if (plane[j] !== plane[j + 2]) different++;
    }
  }
  assert.ok(different > 50);
});
