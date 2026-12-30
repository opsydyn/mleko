import test from 'node:test';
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
function pixels(prog, vars = {}, w = 1, h = 1) {
  return Array.from(prog.render(vars, w, h)).filter((_, i) => i % 4 !== 3);
}
function rgb(values) {
  return values.map((x) => Math.round(255 * x));
}

test('if and ternary select exact lanes, including after a masked division by zero', () => {
  const s = shader(
    'float2 a,b; shader_body {a=uv; b=1-a; ret=0; if (a.x<.5) {float a=.125; ret.r=a; if (b.x>=.5) ret.g=1;} else ret.r=.75; ret.b=uv.x>.5 ? .25 : (uv.x==.25 ? .5 : 0.0/0.0);}'
  );
  assert.deepEqual(pixels(s, {}, 2), rgb([0.125, 1, 0.5, 0.75, 0, 0.25]));
  assert.match(s.glsl, /!= 0\.0 \?/);
  assert.ok(!s.wide);
  assert.throws(() => fragment('if (uv.x) {float x=1;} ret=x;'), /Unknown shader input/);
  assert.throws(() => fragment('if(1){float n;float n;}ret=0;'), /Duplicate/);
});

test('bounded loops distinguish counter types, integer division and floating modulo', () => {
  assert.deepEqual(
    pixels(
      fragment(
        'int limit=3; int i=0; float s=0; while(i<=limit){s+=i/limit;i++;} float j=0; float f=0; while(j<=limit){f+=j/limit;j++;} ret=float3(s*.25,f*.25,j*.125);'
      )
    ),
    rgb([0.25, 0.5, 0.5])
  );
  assert.deepEqual(
    pixels(fragment('int n=1;float t=-.25;ret=float3((1+n%2)*.5,n%2-.5,t%1);')),
    rgb([1, 0.5, 0.75])
  );
  assert.deepEqual(
    pixels(
      fragment(
        'int n=int(uv.x*2);for(int j=0;j<=3;j++){float a=.125;ret.r+=a;}ret.g=n%2; ret.b=.5+int(-3)%2*.25;'
      ),
      {},
      2
    ),
    rgb([0.5, 0, 0.25, 0.5, 1, 0.25])
  );
  for (const body of [
    'int n=0;while(n<3){ret=n;}',
    'int n=0;while(n<3){ret=n;n--;}',
    'int n=0;int end=1;while(n<=end){end++;ret=n;n++;}',
    'int n=0;int end=1;while(n<=end){end=5;ret=n;n++;}',
    'int n=0;while(n<3){n=0;ret=n;n++;}',
    'int n=0;while(n<q1){ret=n;n++;}',
    'for(int n=0;n<1000;n++){ret=n;}',
    'for(int a=0;a<9;a++){for(int b=0;b<9;b++){ret=b;}}',
    'for(int j=0;j<3;j++){ret=1;}ret=j;',
  ])
    assert.throws(
      () => fragment(body),
      (err) => err.offset === 17 && /Milk comp/.test(err.message)
    );
});

test('packed q lanes alias scalar writes, matrices keep row-major order and declarations shadow globals', () => {
  const p = shader(
    'float3 p; shader_body {float2 p=mul(float2(.25,.75),float2x2(_qa)); float2x2 m={.125,.25,.5,.75}; ret=float3(p,mul(m,float2(.25,.75)).y);}'
  );
  assert.deepEqual(
    pixels(p, { q1: 0.125, q2: 0.25, q3: 0.5, q4: 0.75 }),
    rgb([0.40625, 0.625, 0.6875])
  );
  const s = fragment(
    '_qa=float4(.25,.5,.75,1); if (uv.x<.5) q1=.125; else _qa.z=.25; ret=float3(_qa.x,q3,_qa.w);'
  );
  assert.deepEqual(pixels(s, {}, 2), rgb([0.125, 0.75, 1, 0.25, 0.25, 1]));
  assert.throws(() => fragment('ret=mul(float2(1,2),float2x2(1,2));'), /matrix/);
});

test('composite uv aliases, mixed widths and grouped scalar operands use the reference profile', () => {
  const s = fragment(
    'uv.y+=.25; uv_orig.x=.75; float3 c=float3(uv_orig,.125); float2 v=c*float2(.5,.75); ret=float3(v,(uv_orig*(.25,.75)).x);'
  );
  assert.deepEqual(pixels(s), rgb([0.375, 0.5625, 0.1875]));
  const warp = compile({
    blocks: [block('warp', 'shader_body {uv+=.25;ret=float3(uv,uv_orig.x);}')],
  }).warp;
  assert.deepEqual(pixels(warp), rgb([0.75, 0.75, 0.5]));
});

test('declared unavailable image uses a one pixel opaque black texture, unknown samplers still fail', () => {
  const s = shader(
    'sampler sampler_pc_missing;float4 texsize_missing;shader_body {float4 v=tex2D(sampler_pc_missing,uv);ret=float3(v.r,v.a,texsize_missing.w);}'
  );
  assert.deepEqual(pixels(s), [0, 255, 255]);
  assert.deepEqual(s.missingImages, ['missing']);
  assert.ok(Object.isFrozen(s.missingImages));
  assert.throws(
    () => shader('sampler3D sampler_main; shader_body {ret=tex2D(sampler_main,uv);}'),
    /dimension mismatch/
  );
  assert.throws(
    () => shader('sampler sampler_rand03; shader_body {ret=tex2D(sampler_rand03,uv);}'),
    /Unknown sampler/
  );
  assert.throws(
    () =>
      shader('sampler sampler_noise_unknown; shader_body {ret=tex2D(sampler_noise_unknown,uv);}'),
    /Unknown sampler/
  );
  assert.throws(() => fragment('ret=tex2D(sampler_missing,uv);'), /Unknown sampler/);
  assert.throws(() => fragment('ret=tex3D(sampler_main,float3(uv,0));'), /dimension mismatch/);
});

test('random uniforms agree with sequential draws after arbitrary seeks and repeated frames', () => {
  const blocks = ['warp', 'comp'].map((n) =>
    block(n, 'shader_body {ret=float3(rand_preset.x,rand_frame.y,rand_frame.w);}')
  );
  const s = compile({ blocks });
  let state = 1;
  const draws = Array.from({ length: 1024 }, () => {
    state = (state * 16807) % 2147483647;
    return (state % 7381) / 7380;
  });
  for (const frame of [7, 1, 3, 0, 7])
    for (const [i, stage] of ['warp', 'comp'].entries()) {
      const offset = 368 + frame * 56 + i * 28;
      assert.deepEqual(
        pixels(s[stage], { frame }),
        rgb([draws[i * 184], draws[offset + 1], draws[offset + 3]])
      );
    }
});

test('hue and roaming inputs vary with time and preserve projectM phase constants', () => {
  const roam = fragment('ret=float3(roam_cos.x,slow_roam_sin.z,M_PI*M_INV_PI_2);');
  assert.deepEqual(pixels(roam), rgb([0.5 + 0.5 * Math.cos(1.2), 0.5 + 0.5 * Math.sin(4.5), 0.5]));
  const hue = fragment('ret=hue_shader;');
  assert.deepEqual(
    pixels(hue)[0],
    Math.round((255 * (0.8735154 + 0.6839196 + 0.9839382 + 0.8265635)) / 4)
  );
  assert.notDeepEqual(pixels(hue, { time: 1 }, 4), pixels(hue, {}, 4));
});
