// Confirm a real single-file overflow keeps the original instrument live
// and leaves every movement recoverable in independently compilable files.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createGesturePass,gestureParts} from '../src/carbon-trace.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const source=read('Longplay.mleko').toString(),start=engine.compile(source);
assert(start.ok,start.message);
const targets=engine.carbon.gestureTargets(start),pass=createGesturePass();
const total=1_000_000;
for(let i=0;i<total;i++){
  const beat=i*.02000123456789,value=((i*43)%99991)/99991;
  assert(pass.push(targets[i%targets.length],beat,value));
}
const keys=pass.finish(start.gestures);
assert(keys.length>=total);
assert.throws(()=>carbonSyntax(source).setGestures(keys),/64 MiB/);
assert.equal(pass.size,total);
assert.equal(engine.carbon.current,start);
const ordered=keys.slice().sort((a,b)=>a.beat-b.beat);
let exact=0;
const parts=[];
for(const part of gestureParts(source,keys,carbonSyntax)){
  const bytes=Buffer.byteLength(part.source);
  assert(bytes<=64*1024*1024);
  const plan=engine.check(part.source);
  assert(plan.ok,plan.message);
  assert.equal(engine.carbon.current,start);
  for(const p of plan.gestures){
    const q=ordered[exact++];
    assert.equal(p.beat,q.beat);
    assert.equal(p.target,q.target);
    assert.equal(p.value,q.value);
    assert.equal(p.curve,q.curve);
  }
  parts.push({bytes,points:plan.gestures.length,sha256:sha(part.source)});
}
assert(parts.length>1);
assert.equal(exact,ordered.length);
const result={playerSHA256:sha(read('dist/Carbon-Longplay.html')),oversizeRejected:true,
  points:total,preservedOriginalPoints:exact-total,activePlanUnchanged:true,exact,parts};
console.log(result);
writeFileSync(new URL('../evidence/conductor-longplay-overflow.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
