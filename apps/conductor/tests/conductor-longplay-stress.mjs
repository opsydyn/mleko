// Two hours in accelerated musical time. No audio files, physical devices,
// timers or browser rendering are involved in this check.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeEngine} from '../src/engine.mjs';
import {createGesturePass} from '../src/carbon-trace.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {createCarbonSession} from '../src/carbon-session.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
const wasm=read('dist/mleko.wasm');
const engine=await makeEngine(wasm,{events:[],kicks:[]}),core=engine.carbon;
const base=read('Longplay.mleko').toString(),start=engine.compile(base);
assert(start.ok,start.message);
const names=core.gestureTargets(start);
assert.equal(names.length,21);
const seconds=7200,rate=100,total=seconds*rate;
const report={node:process.version,accelerated:true,seconds,eventsPerSecond:rate,points:total,
  lanes:names.length,playerSHA256:sha(read('dist/Carbon-Longplay.html')),wasmSHA256:sha(wasm),
  timingsMs:{}};
let t=performance.now();
function step(key){
  const end=performance.now();
  report.timingsMs[key]=Math.round(end-t);
  console.log(key,report.timingsMs[key],'ms');
  t=end;
}
// 120 BPM with tiny timing offsets. Include crests, exact MIDI fractions,
// binary64 values near zero, and differences well below the old tolerance.
const beat=i=>i*.02+(i%17)*.000000131;
const value=i=>i%511===0?Number.MIN_VALUE:i%19===0?(i%128)/127:
  i%23===0?.5+Number.EPSILON:((i*1709+359)%65537)/65537;
const lane=i=>names[i%names.length];
function capture(){
  const pass=createGesturePass();
  for(let i=0;i<total;i++)assert(pass.push(lane(i),beat(i),value(i)));
  assert.equal(pass.size,total);
  for(const name of names)assert(pass.points(name).length>34000);
  step('capture');
  const keys=pass.finish([]);
  assert.equal(keys.length,total);
  step('finish');
  return carbonSyntax(base).setGestures(keys);
}
const source=capture();
step('serialize');
report.bytes=Buffer.byteLength(source);
report.sourceSHA256=sha(source);
assert(report.bytes>40*1024*1024 && report.bytes<64*1024*1024);
const plan=engine.compile(source);
assert(plan.ok,plan.message);
assert.equal(plan.gestures.length,total);
step('compile');
const session=createCarbonSession(core.check,null);
const blob=await session.pack({source,manual:-1,volume:.72,reduced:false,take:null,
  decks:['A','B'].map(name=>({name,file:null,loop:false,time:0,speed:1,tune:0}))});
assert(engine.compile(base).ok);
const loaded=await session.stage(blob);
assert.equal(loaded.data.source,source);
assert.equal(loaded.plan.gestures.length,total);
report.sessionExact=true;
step('sessionSaveAndRestore');
for(let i=0;i<total;i++){
  const p=loaded.plan.gestures[i];
  assert.equal(p.beat,beat(i));
  assert.equal(p.value,value(i));
  assert.equal(p.target,lane(i));
  assert.equal(p.curve,'linear');
  assert.equal(core.gestureFrame(loaded.plan,beat(i))[lane(i)],value(i));
}
report.exactPoints=total;
step('replayEveryPoint');
let worst=0;
for(let j=0;j<100000;j++){
  const i=(j*34439)%(total-names.length),next=i+names.length;
  // Switch records on a subset of seeks to exercise resident page invalidation.
  if(j%17===0)core.gestureFrame(start,4);
  assert.equal(core.gestureFrame(loaded.plan,beat(i))[lane(i)],value(i));
  const mid=(beat(i)+beat(next))/2,weight=(mid-beat(i))/(beat(next)-beat(i));
  const expected=value(i)+(value(next)-value(i))*weight;
  const actual=core.gestureFrame(loaded.plan,mid)[lane(i)];
  worst=Math.max(worst,Math.abs(actual-expected));
}
step('randomSeeksAndMidpoints');
assert(worst<2e-15);
report.randomSeeks=100000;
report.maxInterpolationError=worst;
report.wasmMiB=engine.wasm.memory.buffer.byteLength/(1024*1024);
report.peakResidentMiB=Math.round(process.resourceUsage().maxRSS/1024);
console.log(report);
writeFileSync(new URL('../evidence/conductor-longplay-stress.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
