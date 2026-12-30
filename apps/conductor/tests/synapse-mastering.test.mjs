import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {measure,renderMaster,encodeWav} from '../synapse/mastering/render.mjs';

const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),score=String(read('mastering/Mastering.mleko'));
const compile=await compiler(wasm,...Array(11).fill(true));
const policy=compile(score,5).memory.mastering;
const bell={hz:1000,gain:4,threshold:-18,ratio:1,width:100};
const compress={...bell,gain:0,ratio:3,width:115};
function tone(amp=.5,rate=48000,n=rate){
  const left=Float32Array.from({length:n},(_,i)=>amp*Math.sin(2*Math.PI*i*1000/rate));
  return {rate,left,right:left.slice()};
}
test('Mastering policy is typed and isolated',async()=>{
  assert.deepEqual(policy,{stages:6,headroom:1,wav:true});
  assert.equal(compile(score.replace('wav permit','wav off'),5).memory.mastering.wav,false);
  for(const [from,to] of [['stages 6','stages 9'],['headroom 1','headroom 0'],['wav permit','wav auto']])
    assert.throws(()=>compile(score.replace(from,to),5));
  const old=await compiler(wasm,...Array(10).fill(true));
  assert.throws(()=>old(score,5));
});
test('Integrated gates, short clips, silence and delayed intersample peaks',async()=>{
  for(const rate of [44100,48000,96000]){
    const {lufs}=await measure(tone(.5,rate));
    assert.ok(Math.abs(lufs+6.02)<.08);
  }
  assert.equal((await measure(tone(0))).lufs,null);
  assert.equal((await measure(tone(.5,48000,18000))).lufs,null);
  const burst=tone(.5,48000,480000);
  for(const lane of [burst.left,burst.right])for(let i=48000;i<lane.length;i++)lane[i]*=.003;
  assert.ok((await measure(burst)).lufs> -7);
  const tail=tone(0,48000,49001);
  tail.left.set([.8,.8,-.8,-.8,.8,.8],tail.left.length-6);
  assert.ok((await measure(tail)).peak>0);
});
test('Master ceiling and sample-exact 24-bit WAV at the original mix rate',async()=>{
  const mix=tone(.95,44100,48001),ref=tone(.22),backup=structuredClone([mix,ref]);
  mix.right.fill(0);backup[0].right.fill(0);
  const {master,trim,song}=await renderMaster([mix,ref],[bell],policy);
  assert.ok(trim<0&&master.peak<=-1&&master.peak> -1.01);
  assert.deepEqual([mix,ref],backup);
  const wav=Buffer.from(await (await encodeWav(song)).arrayBuffer());
  assert.equal(wav.readUInt32LE(24),44100);
  assert.equal(wav.readUInt16LE(34),24);
  assert.equal(wav.length,44+mix.left.length*6);
  for(let i=0;i<mix.left.length;i++){
    assert.equal(wav.readIntLE(44+6*i,3)/8388608,song.left[i]||0);
    assert.equal(wav.readIntLE(47+6*i,3),0);
  }
});
test('Chain order matters, reference stays out of the render and quiet audio is not raised',async()=>{
  const mix=tone(.3),ref=tone(.5);
  const a=await renderMaster([mix,ref],[bell,compress],policy);
  const b=await renderMaster([mix,ref],[compress,bell],policy);
  const c=await renderMaster([mix,tone(0)],[bell,compress],policy);
  assert.equal(a.trim,0);
  assert.notDeepEqual(a.song,b.song);
  assert.deepEqual(a.song,c.song);
});
test('Cancelled and invalid renders produce no download',async()=>{
  const mix=tone();
  await assert.rejects(renderMaster([mix,mix],[],policy));
  await assert.rejects(renderMaster([mix,mix],Array(7).fill(bell),policy));
  await assert.rejects(renderMaster([mix,mix],[bell],policy,()=>true),{name:'AbortError'});
  await assert.rejects(encodeWav(mix,()=>true),{name:'AbortError'});
  mix.left[0]=NaN;
  await assert.rejects(measure(mix));
});
