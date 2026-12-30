import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const binary=readFileSync(new URL('../dist/mleko.wasm',import.meta.url));
const {wasm,sync}=await makeEngine(binary,{events:[],kicks:[]});

// Independent exact integer reference, including ties at half a microsecond.
function reference(frames,rate){
  const total=BigInt(frames),hz=BigInt(rate),count=(total*60n+hz-1n)/hz;
  const rounded=(ticks,base)=>(ticks*1000000n+base/2n)/base;
  const stamp=i=>i===count?rounded(total,hz):rounded(i,60n);
  return {count:Number(count),at(index){
    const i=BigInt(index);
    return {sample:Number(i*hz/60n),us:Number(stamp(i)),duration:Number(stamp(i+1n)-stamp(i))};
  }};
}

test('Cinema maps 60 fps output frames to containing samples and rounded timestamps',()=>{
  for(const rate of [8000,11025,22050,32000,44100,48000,88200,96000,176400,192000,383999,384000]){
    const n=Math.floor(rate/60);
    for(const frames of [1,n-1,n,n+1,rate-1,rate,rate+1,3*rate+1]){
      const clock=sync.video(frames,rate),expected=reference(frames,rate);
      assert.equal(clock.count,expected.count);
      let end=0;
      for(let i=0;i<clock.count;i++){
        const row=clock.at(i);
        assert.deepEqual(row,expected.at(i));
        assert.equal(row.us,end);
        assert(row.sample>=0&&row.sample<frames);
        end+=row.duration;
      }
      assert.equal(end,Math.round(frames*1e6/rate));
    }
  }
});

test('Cinema remains locked through every frame of a 4h 10m RF64 take and partial tail',()=>{
  const total=720000041,rate=48000;
  const clock=sync.video(total,rate);
  assert.equal(clock.count,900001);
  let next=0;
  for(let i=0;i<clock.count;i++){
    const {sample,us,duration}=clock.at(i);
    assert.equal(sample,i*800);
    assert.equal(us,Math.round(i*1e6/60));
    assert.equal(us,next);
    next+=duration;
  }
  assert.equal(next,15000000854);
  assert.deepEqual(clock.at(clock.count-1),{sample:720000000,us:15000000000,duration:854});
});

test('Random access uses full-width frame indices, PCM positions and PTS beyond 32 bits',()=>{
  const high=2**32,maximum=Number.MAX_SAFE_INTEGER;
  for(const rate of [8000,32000,44100,48000,96000,384000]){
    const limit=Number(BigInt(maximum)*BigInt(rate)/1000000n);
    const frames=Math.min(1501199875790151,limit);
    const expected=reference(frames,rate),clock=sync.video(frames,rate);
    assert.equal(clock.count,expected.count);
    assert(clock.count>high);
    const first=clock.at(0);
    for(const i of [clock.count-1,high-1,high,high+1,Math.floor(high*60/rate),1,clock.count-2,0]){
      assert.deepEqual(clock.at(i),expected.at(i));
      assert.deepEqual(sync.video(1,8000).at(0),{sample:0,us:0,duration:125});
    }
    assert.deepEqual(first,expected.at(0));
    assert.throws(()=>sync.video(frames+1,rate),RangeError);
  }
});

test('Invalid ranges, indices and undersized output rows fail before writing',()=>{
  for(const [frames,rate] of [[0,48000],[-1,44100],[1.5,44100],[1,7999],[1,48000.5],[1,384001],
                             [NaN,8000],[1,Infinity],[2**53,384000],[1501199875790151,96000]]){
    assert.throws(()=>sync.video(frames,rate),RangeError);
    assert.equal(wasm.mleko_sync_video_count(frames,rate),0);
  }
  for(const [frames,rate] of [['1',48000],[1,'48000']])
    assert.throws(()=>sync.video(frames,rate),RangeError);
  const clock=sync.video(48000,48000);
  const ptr=wasm.blood_alloc(32,16);
  const region=new Float64Array(wasm.memory.buffer,ptr,4);
  region.fill(-1);
  for(const bad of [-1,.25,clock.count,2**32,NaN,Infinity]){
    assert.throws(()=>clock.at(bad),RangeError);
    assert.equal(wasm.mleko_sync_video_frame(48000,48000,bad,ptr,3),0);
  }
  assert.equal(wasm.mleko_sync_video_frame(48000,48000,5,ptr,2),0);
  assert.deepEqual([...region],[-1,-1,-1,-1]);
  assert.equal(wasm.mleko_sync_video_frame(48000,48000,5,ptr,3),1);
  assert.deepEqual([...region],[4000,83333,16667,-1]);
});
