import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createLiveRaster} from '../src/carbon-live-raster.mjs';
const bytes=readFileSync(new URL('../dist/live-raster.wasm',import.meta.url));
test('Live SIMD additive traces match the portable raster, including clipping and fractional edges',()=>{
  const w=1920,h=1080,simd=createLiveRaster(bytes,w,h);
  assert.equal(createLiveRaster(bytes,w-1,h),null);
  const palette=Float32Array.from({length:w*4},(_,i)=>i%4===3?0:i%191);
  simd.setPalette(1,palette);
  const bed={width:w,height:h};
  const pixels=new Uint8ClampedArray(w*h*4);
  const stage=readFileSync(new URL('../src/carbon-stage-art.mjs',import.meta.url),'utf8');
  const body=stage.slice(stage.indexOf('function trace('),stage.indexOf('function resize('));
  const trace=Function('bed','pixels','const {abs,min,max,sqrt}=Math,raster=null;'+body+';return trace')(bed,pixels);
  for(let i=0;i<219;i++){
    const line=[i*10-160,30*i%1200,Math.sin(i*.63)*1320+930,Math.cos(i)*865+529];
    simd.line(...line,1,.47);trace(...line,palette,.47);
  }
  let diffs=0,max=0;
  for(let i=0;i<pixels.length;i++){
    const d=Math.abs(pixels[i]-simd.data[i]);
    if(d){diffs++;max=Math.max(max,d);}
  }
  assert.ok(max<=1&&diffs<150,'float rounding only: '+diffs+' changes, peak '+max);
});
