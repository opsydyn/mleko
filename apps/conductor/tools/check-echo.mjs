// End-to-end detection on transformed PCM. The detector sees no edit metadata.
import assert from 'node:assert/strict';
import {scanDemo} from './scan-demo.mjs';
import {fixture,channels} from './echo-fixture.mjs';
import {createTakeModel} from '../src/takes.mjs';
const s = await scanDemo('Echo.mleko');
const plan = s.compile(s.source);
const engine = s.engine;
const model = createTakeModel();
const cases = [];
const close = (x,y,limit=1e-7)=>assert(Math.abs(x-y)<=limit,x+' vs '+y);
for(const [name,speed,shift,options] of [
  ['unchanged',1,0,{}],['faster',1.2,0,{}],['slower, lower',0.8,-4,{}],
  ['transposed',1,4,{}],['overdub',1,0,{layer:0.5}],
  ['filtered',1,0,{eq:'highpass=f=160,lowpass=f=3000'}],
  ['local tempo change',1.05,0,{local:true}],
  ['combined',1.2,3,{layer:0.26,eq:'highpass=f=95'}],
  ['different excerpt',1.2,3,{other:true}]
]) {
  const f=await fixture({speed,shift,...options});
  const map=await s.analyse(channels(f.data));
  const matches=engine.refrains();
  const result={name,speed,shift,options,matches:matches.length};
  cases.push(result);
  if(options.other) {assert.equal(matches.length,0);continue}
  assert.equal(matches.length,1,name);
  const [m]=matches, {times,tempo,semitones}=m.alignment;
  assert.equal(semitones,shift);
  if(!options.local) {
    for (const [i,t] of times.entries()) close(t,m.start+(m.end-m.start)*i/m.beats,0.026);
    close(tempo,speed-1,0.025);
    close(m.start,f.at+(m.sourceStart-0.23)/speed,0.05);
  }
  if(options.local) assert(times.some((t,i)=>Math.abs(t-m.start-(m.end-m.start)*i/m.beats)>0.02));
  for(let i=0;i<m.beats;i++) {
    assert(times[i+1]>times[i]);
    close(engine.recallAt(times[i]).sourceBeat,m.from+i);
    close(engine.motionAt((times[i]+times[i+1])/2).recall.sourceBeat,m.from+i+0.5);
  }
  assert(!engine.recallAt(m.end));
  const taps=[model.tap(0,9,1),model.tap(2.5,4,0.62)];
  const saved=model.write(taps);
  const clock=engine.styleTimeline();
  const hits=model.recalls(taps,matches,clock,map.duration,{from:m.from},
    plan.refrain.gain,engine.varyTap).window(0,map.duration);
  assert.equal(hits.length,2);
  close(hits[0].at,m.start);
  close(engine.recallAt(hits[1].at).sourceBeat,m.from+2.5+m.evolution.outputs.swing);
  assert.equal(model.write(taps),saved);
  Object.assign(result,{m,hits});
  if(name==='combined'){
    for(const [term,replacement] of [['key: 6st','key: 1st'],['tempo: 0.3','tempo: 0.04']]){
      const strict=engine.check(s.source.replace(term,replacement),s.project);
      assert(strict.ok);
      assert.equal(engine.refrains(strict).length,0,term);
    }
    const plain=engine.check(s.source.replace(/    evolve \{[^}]*\}/,''),s.project);
    assert(plain.ok);
    const exact=model.recalls(taps,engine.refrains(plain),clock,map.duration,{from:m.from},
      plan.refrain.gain,engine.varyTap).window(0,map.duration);
    close(exact[1].at,(times[2]+times[3])/2);
    assert.equal(exact[1].key,4);
  }
}
await s.analyse([new Float32Array(48000*15)]);
assert.deepEqual(engine.refrains(),[]);
console.log(JSON.stringify({cases,silence:true,strictLimits:true},null,2));
