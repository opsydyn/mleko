import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Reference,Knowledge} from '../synapse/reference/session.mjs';
import {compare,clock} from '../synapse/reference/compare.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true,true,true,true);
const score=String(read('reference/Reference.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
function tone(levels,hz=1000,rate=48000,invert=false){
  const frames=levels.length*rate;
  const b=Buffer.alloc(44+frames*4);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  [16,131073,rate,rate*4,1048580].forEach((v,i)=>b.writeUInt32LE(v,16+i*4));
  b.write('data',36);b.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){
    const x=Math.round(32767*levels[Math.floor(i/rate)]*Math.sin(2*Math.PI*hz*i/rate));
    b.writeInt16LE(x,44+4*i);b.writeInt16LE(invert?-x:x,46+4*i);
  }
  return new Blob([b]);
}
test('Reference grammar is isolated and bounded',async()=>{
  assert.deepEqual(policy.reference,{permit:true,relative:true,window:5,matched:true});
  for(const [a,b] of [['window 5','window 0'],['window 5','window 21'],['alignment relative','alignment wrong'],['audition matched','audition loud']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  const old=await compiler(wasm,true,true,true,true,true,true);
  assert.throws(()=>old(score,5));
  assert.equal(clock(60.015),'01:00.015');
});
test('K weighting tracks analytic level change, image cancellation and low band contrast',async()=>{
  const r=await compare([tone([.5]),tone([.25],1000,44100,true)],wasm,policy);
  assert.ok(Math.abs(r.rows[0].delta-6.02)<.05);
  assert.ok(Math.abs(r.rows[0].x+6.02)<.15);
  assert.equal(r.rows[2].delta,-100);
  assert.equal(r.rows[2].ref.fold,-120);
  assert.ok(r.report.length<2000);
  const bands=await compare([tone([.5],50),tone([.5],9000)],wasm,policy);
  assert.ok(Math.abs(bands.rows[3].delta)>85);
});
test('Relative and elapsed cues map unequal durations and expose the biggest energy transition',async()=>{
  const p=compile(score.replace('window 5','window 1'),5).memory;
  const files=[tone([.4,.1,.2]),tone([.4,.4,.4,.4,.4,.4])];
  const a=await compare(files,wasm,p);
  assert.equal(a.rows[0].mix.at,1);assert.equal(a.rows[0].ref.at,2);
  const shift=a.rows.find(n=>n.slot===6);
  assert.equal(shift.mix.boundary,1);assert.equal(shift.ref.boundary,2);
  assert.ok(Math.abs(shift.delta+12.04)<.05);
  const b=await compare(files,wasm,{...p,reference:{...p.reference,relative:false}});
  assert.equal(b.rows[0].ref.at,1);
  assert.notEqual(a.rows[0].id,b.rows[0].id);
});
test('Silence has no invented crest, stereo or band findings',async()=>{
  const pair=await compare([tone([0]),tone([0])],wasm,policy);
  assert.deepEqual(pair.rows.map(n=>n.slot),[1,5]);
  assert.doesNotMatch(pair.report,/NaN|Infinity/);
  await assert.rejects(compare([tone([0]),tone([0])],wasm,{...policy,reference:{permit:false}}));
});
test('Only confirmed pairs consume the shared laboratory budget and default access refuses reports',t=>{
  const dir=mkdtempSync(join(tmpdir(),'reference-'));
  const library=new Knowledge(dir);
  t.after(()=>{library.close();rmSync(dir,{recursive:true,force:true})});
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Fixture',async step(){throw Error('Unexpected provider call')}}));
  const s=new Reference(agents,compile,library);
  const send=extra=>s.command({action:'compare',score,revision:s.revision,sizes:[2000,1300],confirm:true,...extra});
  for(const extra of [{confirm:false},{sizes:[10,20]},{sizes:[1000,129000000]},{score:score.replace('compare permit','compare off')},{score:score.replace('taffeta permit','taffeta off')}])
    assert.throws(()=>send(extra));
  assert.equal(s.runs,0);send({});assert.equal(s.runs,1);
  assert.throws(()=>send({score:score.replace('runs 8','runs 1')}));
  assert.throws(()=>send({action:'start',objective:'Review',comparison:'Reference v1 · data',score:score.replace('access approved','access local')}));
  assert.equal(s.calls,0);
});
