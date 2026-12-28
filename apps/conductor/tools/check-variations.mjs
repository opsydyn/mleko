// Run against the player's existing local recording. No audio is written.
import assert from 'node:assert/strict';
import { scanDemo } from './scan-demo.mjs';
import { createRefrainSource } from '../src/refrain-source.mjs';
import { createTakeModel } from '../src/takes.mjs';

const {engine, source, project, compile, sampleRate, channels, analyse} =
  await scanDemo('Variations.mleko');
const plan = compile(source);
const map = await analyse(channels);
const changes = engine.refrains();
const doc = createRefrainSource(source);
const near = (a,b,eps=1e-8) => assert(Math.abs(a-b)<eps, a+' != '+b);
const check = code => {
  const draft = engine.check(code,project);
  assert(draft.ok,draft.message);
  return draft;
};
const exact = check(doc.toggle(false));
const grid = engine.styleTimeline();
assert.deepEqual(changes.map(m=>[m.from,m.at,m.evolution.inputs.visits]),
  [[0,16,1],[32,40,1],[32,48,2],[32,56,3]]);
const originals = engine.refrains(exact);
const before = JSON.stringify(changes);
assert(Object.isFrozen(changes));
let samples=0;
for (const pair of [...changes].reverse()) {
  const {inputs,outputs} = pair.evolution;
  assert(Object.isFrozen(inputs) && Object.isFrozen(outputs));
  near(inputs.contrast,1-pair.similarity);
  near(outputs.turn,inputs.visits*0.095 + 0.18*inputs.bass);
  near(outputs.hue,inputs.visits*0.21 + 0.4*inputs.brightness);
  near(outputs.swing,inputs.visits*0.04 + inputs.brightness*0.1);
  assert.equal(engine.recallAt(pair.end),null);
  for(const delta of [0.25,1.5,2.25,5.75,3,4,0.5,3]) {
    const time=grid.secondsAt(pair.at+delta);
    const layout=engine.motionAt(time);
    const ref=engine.motionAt(time,exact);
    near(layout.recall.sourceBeat,pair.from+delta);
    near(layout.recall.weight,ref.recall.weight);
    const memory=layout.replay.memory, dry=ref.replay.memory;
    for(const [i,layer] of memory.ensemble.entries()) {
      const plain=dry.ensemble[i];
      near(layer.cue.abstract, Math.min(1,plain.cue.abstract+outputs.abstract));
      near(layer.cue.spread,plain.cue.spread*(1+outputs.spread));
      assert.deepEqual(layer.weights,plain.weights);
      assert(!plain.variation);
      for(const row of [layer.variation.rotation,layer.variation.colour])
        for(let a=0;a<3;a++) for(let b=0;b<3;b++)
          near([0,1,2].reduce((v,i)=>v+row[3*a+i]*row[3*b+i],0),Number(a===b));
    }
    const w=layout.recall.weight;
    const music=plan.milkRuntime.controls(time).music;
    near(music.abstract,w*memory.cue.abstract+(1-w)*(layout.replay.present?.cue.abstract??0));
    samples++;
  }
}

// Editing a rule keeps the same pairs and re-evaluates just the response.
const reversed = check(doc.setTerm('shift','visits',-2));
const newPairs=engine.refrains(reversed);
assert.deepEqual(newPairs.map(p=>p.evolution.outputs.shift),[-2,-2,-4,-6]);
for (const [i,{evolution,...match}] of newPairs.entries()) {
  assert.deepEqual(match,originals[i]);
  assert.deepEqual(evolution.inputs,changes[i].evolution.inputs);
}
assert.equal(engine.current,plan);
assert.equal(JSON.stringify(engine.refrains()),before);
const model = createTakeModel();
const recorded = [model.tap(0,9,1),model.tap(0.5,4,0.62)];
const saved = model.write(recorded);
const linked = model.recalls(recorded,changes,grid,map.duration,{from:32},plan.refrain.gain,engine.varyTap);
const hits=linked.window(0,map.duration);
assert.deepEqual(hits.map(t=>t.key),[1,5,2,6,3,7]);
assert.equal(model.write(recorded),saved);
const next=linked.window(map.duration,2*map.duration);
for(const [i,tap] of next.entries()) {
  near(tap.at-hits[i].at,map.duration);
  assert.equal(tap.key,hits[i].key);
}

// Isolate the musical response from the visit count. Mirror one four-second
// excerpt at different gains under the same pinned grid in separate scans.
const fixed = source.replace('origin: auto','origin: 0s, tempo: 120bpm')
  .replace('span: 6beat','span: 8beat').replace('threshold: 0.75','threshold: 0.98');
const pinned = compile(fixed);
const controls=[];
for(const gain of [1,0.5,0.25]) {
  const data = channels.map(ch => {
    const local=ch.slice(0,12*sampleRate);
    for(let i=0;i<4*sampleRate;i++) local[i+8*sampleRate]=gain*ch[i];
    return local;
  });
  await analyse(data);
  const pairs=engine.refrains(pinned);
  assert.deepEqual(pairs.map(r=>[r.from,r.at]),[[0,16]]);
  const {inputs,outputs}=pairs[0].evolution;
  assert.equal(inputs.visits,1);
  near(inputs.energy,(gain*gain-1)/(gain*gain+1),0.002);
  near(inputs.bass,0,0.002);
  near(inputs.brightness,0,0.002);
  controls.push({gain,similarity:pairs[0].similarity,inputs,outputs});
}
for(const k of ['spread','pressure']) {
  assert(controls[0].outputs[k]>controls[1].outputs[k]);
  assert(controls[1].outputs[k]>controls[2].outputs[k]);
}
engine.setStructure(map);
assert.equal(JSON.stringify(engine.refrains(plan)),before);
console.log(JSON.stringify({recording:'assets/loop.mp3',changes,hits,controls,
  checkedFrames:samples,loopRepeatable:true,sourceIntact:true},null,2));
