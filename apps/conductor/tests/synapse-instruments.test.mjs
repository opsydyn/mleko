import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {compiler} from '../synapse/ensemble/compiler.mjs';
import {Instruments,Knowledge} from '../synapse/instruments/session.mjs';
import {metrics,recipe} from '../synapse/instruments/summary.mjs';
const read=f=>readFileSync(new URL('../synapse/'+f,import.meta.url));
const wasm=read('synapse.wasm'),compile=await compiler(wasm,true,true,true,true,true,true);
const score=String(read('instruments/Instruments.mleko')).replace('iterations 2','iterations 1').replace('access local','access approved');
const policy=compile(score,5).memory;
import {analyse} from '../synapse/instruments/analysis.mjs';
function wav(hz,sign=1,seconds=1){
  const n=48000*seconds;
  const b=Buffer.alloc(44+n*4);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  [16,131073,48000,192000,1048580].forEach((v,i)=>b.writeUInt32LE(v,16+i*4));
  b.write('data',36);b.writeUInt32LE(n*4,40);
  for(let i=0;i<n;i++){
    const x=Math.round(16384*Math.sin(2*Math.PI*hz*i/48000));
    b.writeInt16LE(x,44+i*4);b.writeInt16LE(sign*x,46+i*4);
  }
  return b.buffer;
}
const scan=(hz,sign)=>analyse(wav(hz,sign),wasm,policy.instruments);
test('Blood keeps Instruments permissions isolated from Laboratory',async()=>{
  assert.deepEqual(policy.instruments,{taffeta:true,seconds:600,megabytes:128});
  for(const [a,b] of [['taffeta permit','taffeta auto'],['seconds 600','seconds 0'],['megabytes 128','megabytes 257']])
    assert.throws(()=>compile(score.replace(a,b),5),/Line/);
  const legacy=await compiler(wasm,true,true,true,true,true);
  assert.throws(()=>legacy(score,5));
});
test('Weave measures known RMS, crest, polarity, mono cancellation and silence',async()=>{
  const mono=await scan(440);
  assert.equal(mono.corr,1);assert.equal(mono.side,0);
  assert.equal(mono.peak,.5);
  assert.ok(Math.abs(mono.rms-Math.SQRT1_2/2)<1e-5);
  assert.equal(metrics(mono)[4][1],'3.01 dB');
  const anti=await scan(440,-1);
  assert.equal(anti.corr,-1);assert.equal(anti.side,1);
  assert.equal(metrics(anti)[1][1],'−∞ dB');
  const quiet=await scan(0);
  assert.equal(quiet.count,0);assert.equal(quiet.corr,null);
  assert.equal(quiet.side,null);assert.deepEqual(quiet.bands,[0,0,0]);
});
test('Band energy follows isolated tones and file limits reject invalid inputs',async()=>{
  for(const [i,hz] of [40,800,12000].entries()){
    const s=await scan(hz);
    assert.ok(s.bands[i]>.8);
    assert.equal(s.envelope.length,96);
  }
  await assert.rejects(analyse(wav(440,1,2),wasm,{seconds:1,megabytes:1}),/duration/);
  await assert.rejects(analyse(new ArrayBuffer(8),wasm,policy.instruments),/incomplete/);
});
test('Operator approval binds one summary to the saved plan and strips file identity on sharing',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'instruments-'));
  const library=new Knowledge(dir);
  t.after(()=>{library.close();rmSync(dir,{recursive:true,force:true})});
  const id=library.save({title:'Scan',body:recipe,kind:'experiment',share:false},'Manual',policy);
  const agents=Array.from({length:5},(_,i)=>({name:'Agent'+i,label:'Test',async step(){throw Error('Unexpected call')}}));
  const session=new Instruments(agents,compile,library);
  const send=(action,fields={})=>session.command({action,id,revision:session.revision,score,confirm:true,recipe,size:192044,...fields});
  const summary=await scan(440);
  assert.throws(()=>send('finishAudio',{summary}));
  for(const fields of [{size:128000001},{confirm:false},{score:score.replace('taffeta permit','taffeta off')},{recipe:'other'}])
    assert.throws(()=>send('beginAudio',fields));
  assert.equal(session.runs,0);
  send('beginAudio');
  assert.throws(()=>send('beginAudio'));
  assert.throws(()=>send('finishAudio',{summary:{...summary,corr:9}}));
  send('finishAudio',{summary:{...summary,filename:'private'}});
  assert.throws(()=>send('finishAudio',{summary}));
  assert.doesNotMatch(JSON.stringify(session.snapshot()),/private/);
  send('publish',{kind:'conclusion',share:true});
  const note=library.list()[0];
  assert.match(note.body,/Correlation/);
  assert.doesNotMatch(note.body,/SHA-256|private/);
  assert.equal(note.share,1);
  assert.equal(session.pendingTest,null);
});
test('Different file measurements do not become contradictory mix targets',async()=>{
  const {assess}=await import('../synapse/cognition/intelligence.mjs');
  const meter={origin:'Taffeta · browser measurement',body:'Sample peak  -1.57 dBFS'};
  assert.equal(assess(meter,[{...meter,body:'Sample peak  -1.77 dBFS'}]).conflicts.length,0);
});
