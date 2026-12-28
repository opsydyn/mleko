import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createMilkShaders } from '../../src/milk/shaders.mjs';

const { instance } = await WebAssembly.instantiate(
  readFileSync(new URL('../../dist/mleko.wasm', import.meta.url)),
  {}
);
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
function fragment(body, stage = 'comp') {
  return compile({
    blocks: [{ name: stage, key: stage + '_1', index: 1, text: 'shader_body {' + body + '}' }],
  })[stage];
}

// These checks reconstruct every raw RGBA byte through actual shader
// instructions. The output framebuffer itself always has opaque alpha.
function sampleImage(name, volume = false) {
  const size = volume ? 32 : 256;
  const call = volume
    ? 'tex3D(sampler_' + name + ',float3(uv,q1))'
    : 'tex2D(sampler_' + name + ',uv)';
  const rgb = fragment('ret=' + call + '.rgb;');
  const alpha = fragment('ret=' + call + '.aaa;');
  assert.equal(rgb.wide, null);
  const chunks = [];
  for (let z = 0; z < (volume ? 32 : 1); z++) {
    const vars = { q1: (z + 0.5) / size };
    const bytes = rgb.render(vars, size, size).slice();
    const a = alpha.render(vars, size, size);
    for (let i = 0; i < bytes.length; i += 4) bytes[i + 3] = a[i];
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

test('native 2D sampler reconstructs the reference noise and cells images byte for byte', () => {
  // Hashes from Mleko’s independent projectM texel captures and SOIL2 cells.
  for (const [name, expected] of Object.entries({
    noise_lq: '95cfd8dd4087e87812f37306d0782809c53abfa76d67b477099eb6c5af67882f',
    noise_mq: 'f0cd823ed98fc99682faa8a0901a9fcc036427b1da24a676b6dc94c40893d0a6',
    noise_hq: 'b6caccd03c2d467a8a17c4cc26b84a98cb46dac6b7652b73557d493eb7c68d2d',
    cells: 'cdca5c6851208dc3c2f848f3e3f716241fcb30c1879ccab822e12c950dd54a8f',
  })) {
    const got = sampleImage(name);
    assert.equal(createHash('sha256').update(got).digest('hex'), expected, name);
    assert.deepEqual(sampleImage('pw_' + name), got);
  }
});

test('sampling across a repeat seam respects all four filter modes and texsize', () => {
  const img = sampleImage('noise_lq');
  const sample = (mode, coord, stage = 'comp') =>
    fragment('ret=tex2D(sampler_' + mode + '_noise_lq,float2(' + coord + ')).rgb;', stage).render(
      {},
      1,
      1
    )[0];
  const top = img[0];
  const left = img[4 * 255];
  const bottom = img[4 * 255 * 256];
  const diagonal = img[4 * 65535];
  assert.equal(sample('fw', '0,0', 'warp'), Math.round((top + left + bottom + diagonal) / 4));
  assert.equal(sample('pc', '1.5,-1'), left);
  assert.equal(sample('fc', '-1,0'), top);
  assert.equal(sample('pw', '-0.0001,0'), left);
  const dims = fragment(
    'ret=float3(texsize_noise_lq.x/512,texsize_noise_mq.z*64,texsize_cells.w*128);'
  );
  assert.deepEqual([...dims.render({}, 1, 1)], [128, 64, 128, 255]);
});

test('native 3D sampler reconstructs both 32³ volumes and blends across the z seam', () => {
  for (const [name, expected] of Object.entries({
    noisevol_lq: '466336b740ce2ff4eb07c83a9573dbc0fa52f80ecbe95cd41de368b3c4c594a4',
    noisevol_hq: 'd181d78fa0eb41e821685ec16095565347e8f01b7b242eab29b0fff00c7274ee',
  })) {
    const voxels = sampleImage(name, true);
    assert.equal(createHash('sha256').update(voxels).digest('hex'), expected);
    assert.deepEqual(sampleImage('pw_' + name, true), voxels);
    const seam = fragment('ret=tex3D(sampler_' + name + ',float3(uv,-1)).rgb;');
    const got = seam.render({}, 32, 32);
    for (let i = 0; i < got.length; i += 4)
      assert.ok(Math.abs(got[i] - (voxels[i] + voxels[i + 31 * 4096]) / 2) <= 0.51);
    const z = fragment('ret=tex3D(sampler_' + name + ',float3(.5/32,.5/32,uv.x)).rgb;');
    const varying = z.render({}, 32, 1);
    for (let x = 0; x < 32; x++) assert.equal(varying[4 * x], voxels[x * 4096]);
  }
});

test('Blood rejects truncated atlases, invalid opcodes and missing texture lanes', () => {
  const code = reserve(Uint32Array, 10);
  const regs = reserve(Float32Array, 8);
  const buffers = reserve(Uint8Array, 12);
  const atlas = reserve(Uint8Array, 2359296);
  for (const [op, dst, length] of [
    [31, 4, 0],
    [50, 4, 1310719],
    [31, 5, 2359296],
    [52, 4, 1310720],
    [67, 4, 2359295],
    [67, 5, 2359296],
    [68, 4, 2359296],
  ]) {
    code.view.set([0, 0, op, dst, 0, 1, 2, 4, 4, 4]);
    assert.equal(
      wasm.mleko_shader_textures(
        code.ptr,
        10,
        regs.ptr,
        8,
        1,
        1,
        buffers.ptr,
        4,
        buffers.ptr + 4,
        4,
        0,
        0,
        buffers.ptr + 8,
        4,
        atlas.ptr,
        length
      ),
      0
    );
  }
});

test('texture declarations cannot silently swap dimensions or admit undeclared images', () => {
  for (const sample of [
    'tex3D(sampler_noise_lq,float3(uv,0.5))',
    'tex2D(sampler_noisevol_lq,uv)',
    'tex3D(sampler_noisevol_hq,uv)',
    'tex2D(sampler_noise_xq,uv)',
    'tex2D(sampler_custom,uv)',
    'tex2D(sampler_rand10_cloud,uv)',
  ])
    assert.throws(() => fragment('ret=' + sample + '.rgb;'), /sampler|coordinate/i);
});

function program(warp, comp) {
  const blocks = [];
  if (warp) blocks.push({ name: 'warp', index: 1, key: 'warp_1', text: warp });
  if (comp) blocks.push({ name: 'comp', index: 1, key: 'comp_1', text: comp });
  return { blocks };
}
const imageMap = (names) =>
  new Map(names.map((name, i) => [name, new Uint8Array(256 * 256 * 4).fill((i + 1) * 40)]));
const marble =
  'sampler sampler_marble; float4 texsize_marble; shader_body {' +
  'float4 v=tex2D(sampler_marble,uv); ret=float3(v.r,v.a,texsize_marble.w*128);}';

test('the parent accepts RGBA maps from a stage iframe and rejects the wrong element type', () => {
  const images = runInNewContext("new Map([['marble', new Uint8ClampedArray(262144).fill(72)]])");
  assert.equal(images instanceof Map, false);
  const { comp } = compile(program(null, marble), images);
  assert.deepEqual([...comp.render({}, 1, 1)], [72, 72, 128, 255]);
  images.set('marble', runInNewContext('new Float32Array(262144)'));
  assert.throws(() => compile(program(null, marble), images), /RGBA8/);
});

test('declared textures bind independent images on warp and composite, with stable sizes', () => {
  const images = imageMap(['Haze', 'marble', 'glass', 'wood']);
  const text =
    'sampler2D sampler_pc_haze; sampler sampler_fw_glass; sampler sampler_pw_wood; ' +
    'shader_body {ret=float3(tex2D(sampler_pc_haze,uv).r,tex2D(sampler_fw_glass,uv).g,' +
    'tex2D(sampler_pw_wood,uv).a);}';
  const { warp, comp } = compile(program(marble, text), images);
  assert.deepEqual([...warp.render({}, 1, 1)], [80, 80, 128, 255]);
  assert.deepEqual([...comp.render({}, 1, 1)], [40, 120, 160, 255]);
  assert.deepEqual(warp.missingImages, []);
  assert.deepEqual(comp.missingImages, []);
  assert.doesNotMatch(warp.glsl, /marble/i);
  assert.throws(
    () => compile(program(null, 'shader_body {ret=tex2D(sampler_marble,uv).rgb;}'), images),
    /Unknown sampler/
  );
});

test('failed drafts, caller mutations, successful replacements and previous shaders retain the right pixels', () => {
  const images = imageMap(['Marble']);
  const a = compile(program(null, marble), images).comp;
  const check = (shader, value) =>
    assert.deepEqual([...shader.render({}, 1, 1)], [value, value, 128, 255]);
  check(a, 40);
  images.get('Marble').fill(180);
  assert.throws(
    () => compile(program(marble, 'shader_body {ret=invalid;}'), images),
    /Unknown shader input/
  );
  check(a, 40);
  const b = compile(program(null, marble), images).comp;
  images.clear();
  check(b, 180);
  check(a, 40);
  check(b, 180);
  const absent = compile(program(null, marble), images).comp;
  assert.deepEqual(absent.missingImages, ['marble']);
  assert.deepEqual([...absent.render({}, 1, 1)], [0, 255, 255, 255]);
  check(a, 40);
});

test('image slots enforce size, type, count and non-reserved case-insensitive names', () => {
  for (const map of [
    {},
    new Map([['Marble', new Uint8Array(256 * 256)]]),
    new Map([['Marble', new Float32Array(256 * 256 * 4)]]),
    imageMap(['Marble', 'marble']),
    imageMap(['a', 'b', 'c', 'd', 'e']),
    ...[
      'cells',
      'main',
      'texsize_abc',
      'sampler_xyz',
      'blur1',
      'pw_ripples',
      'noise_lq',
      'rand09',
      '../../file',
      'bad-key',
      '1st',
      'x'.repeat(65),
    ].map((name) => imageMap([name])),
  ])
    assert.throws(() => compile(program(null, marble), map), /Milk/);
  const pixels = new Uint8ClampedArray(256 * 256 * 4);
  pixels.set([12, 45, 78, 255]);
  pixels.set([200, 180, 160, 64], 255 * 4);
  const source =
    'sampler sampler_pc_marble; sampler sampler_pw_marble; sampler sampler_fc_marble;' +
    ' shader_body {ret=float3(tex2D(sampler_pc_marble,float2(-.002,0)).r,' +
    'tex2D(sampler_pw_marble,float2(-.002,0)).r,' +
    'tex2D(sampler_fc_marble,float2(1,0)).a);}';
  const { comp } = compile(program(null, source), new Map([['marble', pixels]]));
  assert.deepEqual([...comp.render({}, 1, 1)], [12, 200, 64, 255]);
});
