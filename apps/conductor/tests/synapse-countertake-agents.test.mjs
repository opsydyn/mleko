import test from 'node:test';
import assert from 'node:assert/strict';
import {suggest,ratings} from '../synapse/countertake/agents.mjs';

const rate=48000;
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const source=(id,events=[],settings={})=>({id,take:{rate,frames:rate*3,base:{...base,...settings},events}});
const move=(frame,key,value)=>({frame,key,value});
const span=i=>({start:rate*i,end:rate*(i+1),role:'drop',
  mix:{at:i,level:-16,peak:.5,side:24,crest:18,bands:[38,32,30],ticks:[0,.39,1]}});
const picks=plan=>Object.values(plan).map(v=>v.source);
const all=[span(0),span(1),span(2)];

test('Countertake combines all three processors and keeps the source gestures unchanged',()=>{
  const inputs=[
    source('Tone',[move(0,'gain',2),move(3000,'hz',250),move(8000,'hz',400),move(24000,'gain',0)]),
    source('Punch',[move(200,'threshold',-22),move(1000,'ratio',1.8),move(22000,'ratio',1)]),
    source('Space',[move(0,'spread',115),move(24000,'spread',100)])
  ];
  const snapshot=structuredClone(inputs);
  const [plan]=suggest(inputs,[all[0]]);
  assert.deepEqual(picks(plan),['Tone','Tone','Punch','Punch','Space']);
  for(const {source,fade,reason,scores} of Object.values(plan)){
    assert.equal(fade,0);
    assert.ok(reason);
    assert.equal(scores.length,3);
    assert.ok(scores.every(s=>s.score>=0&&s.score<=100));
    assert.equal(scores.find(s=>s.source===source).reason,reason);
  }
  assert.deepEqual(inputs,snapshot);
  assert.deepEqual(suggest(inputs,[all[0]])[0],plan);
});

test('Countertake can use different performances within EQ and dynamics when the pairing is audible',()=>{
  const inputs=[
    source('Sweep',[move(18720,'hz',100)]),
    source('Level',[move(0,'gain',2)]),
    source('Threshold',[move(0,'threshold',-24)]),
    source('Ratio',[move(0,'ratio',1.8)],{threshold:-6}),
    source('Side',[move(300,'spread',85)])
  ];
  const [plan]=suggest(inputs,[all[0]]);
  assert.deepEqual(picks(plan),['Sweep','Level','Threshold','Ratio','Side']);
  assert.ok(plan.hz.scores[0].score>plan.hz.scores[1].score);
  assert.equal(plan.ratio.scores[0].score,50);
  const [bypass]=suggest([inputs[0],inputs[2]],[all[0]]);
  for(const lane of Object.values(bypass))assert.ok(lane.scores.every(x=>x.score===50));
});

test('Countertake uses measured side and bands, suppresses inaudible motion and avoids heavy compression',()=>{
  const ref={level:-12,side:10,bands:[45,24,31],crest:13};
  const inputs=[source('Flat'),source('Red',[],{spread:120,gain:2,hz:1000,threshold:-42,ratio:3}),
    source('Blue',[],{spread:80,gain:2,hz:100,threshold:-17.25,ratio:1.8})];
  const [p]=suggest(inputs,[{...all[0],ref}]);
  assert.equal(p.spread.source,'Blue');
  assert.equal(p.hz.source,'Blue');
  assert.equal(p.threshold.source,'Blue');
  assert.match(p.spread.reason,/reference/);
  const [mono]=suggest(inputs,[{...all[0],ref,mix:{...all[0].mix,side:0}}]);
  assert.equal(mono.spread.source,'Flat');
  assert.match(mono.spread.reason,/Mono/);
  const [bypass]=suggest(inputs,[all[0]],{automation:{drop:0}});
  assert.ok(Object.values(bypass).every(c=>c.source==='Flat'&&/bypassed/.test(c.reason)));
});

test('Countertake matches crest using the section wet ceiling in the Session processor',()=>{
  const inputs=[source('Light',[],{threshold:-14,ratio:2}),source('Deep',[],{threshold:-29,ratio:2})];
  const spans=[{...all[0],ref:{level:-16,crest:14}}];
  // Both cases aim for 4 dB of reduction. The second one blends in 50% dry signal.
  assert.equal(suggest(inputs,spans)[0].threshold.source,'Light');
  assert.equal(suggest(inputs,spans,{automation:{drop:50}})[0].threshold.source,'Deep');
});

test('Countertake time-weights dense movements, collapses timestamp ties and rewards drift-aware timing',()=>{
  const first=move(18720,'spread',118);
  const sources=[
    source('Later',[move(22100,'spread',118)]),source('On',[first]),
    source('Many',[first,...Array.from({length:100000},(_,i)=>move(18720+Math.floor(i/4),'spread',118))]),
    source('Tie',[first,move(18720,'spread',100)]),
    source('Jitter',Array.from({length:500},(_,i)=>move(18000+i,'spread',i%2?119:80)))
  ];
  const [plan]=suggest(sources,[all[0]]);
  assert.equal(plan.spread.source,'On');
  const [later,on,many,tie,jitter]=plan.spread.scores;
  assert.equal(on.score,many.score);
  assert.ok(on.score>later.score);
  assert.equal(tie.score,50);
  assert.ok(jitter.score<tie.score);
  assert.match(on.reason,/beat/);
});

test('Countertake switches only the stronger lane, latches values and does not switch on ties',()=>{
  const inputs=[
    source('A',[move(0,'gain',2),move(0,'spread',118),move(2*rate,'spread',85)]),
    source('B',[move(rate,'spread',80)])
  ];
  const plan=suggest(inputs,all);
  assert.deepEqual(plan.map(p=>p.gain.source),['A','A','A']);
  assert.deepEqual(plan.map(p=>p.spread.source),['A','B','A']);
  for(const p of plan.slice(1)){
    assert.equal(p.gain.fade,0);
    assert.ok(p.spread.fade>0&&p.spread.fade<=125);
  }
  assert.ok(suggest([source('A'),source('B')],all).every(p=>picks(p).every(x=>x==='A')));
});

test('Countertake excludes incomplete sources and identifies opted-in held tails',()=>{
  const short={...source('Short',[move(0,'gain',4)]),end:rate,recordedFrames:rate};
  const full=source('Full');
  const p=suggest([short,full],all);
  assert.equal(p[0].gain.source,'Short');
  assert.equal(p[1].gain.scores.length,1);
  const hold=suggest([{...short,end:rate*3},full],all);
  assert.equal(hold[1].gain.source,'Full');
  assert.match(hold[1].gain.scores[0].reason,/Held tail/);
  assert.throws(()=>suggest([short],all),/passage 2/);
  assert.deepEqual(suggest([],[]),[]);
});

test('Changing either partner updates the displayed scores without moving the agent picks',()=>{
  const sources=[
    source('Sweep',[move(18720,'hz',100)]),
    source('Boost',[move(0,'gain',2)]),
    source('Low',[move(0,'threshold',-24)]),
    source('Squeeze',[move(0,'ratio',1.8)],{threshold:-6})
  ];
  const [choices]=suggest(sources,[span(0)]);
  const original=structuredClone(choices);
  const lanes=structuredClone(choices);
  for(const key of Object.keys(lanes))assert.equal(ratings(choices,lanes,key),choices[key].scores);
  lanes.gain.source='Sweep';lanes.ratio.source='Low';
  assert.ok(ratings(choices,lanes,'hz').every(s=>s.score===50));
  assert.ok(ratings(choices,lanes,'threshold').every(s=>s.score===50));
  lanes.hz.source='Boost';lanes.threshold.source='Squeeze';
  assert.ok(ratings(choices,lanes,'gain')[1].score<choices.gain.scores[1].score);
  assert.ok(ratings(choices,lanes,'ratio')[3].score<choices.ratio.scores[3].score);
  assert.deepEqual(choices,original);
});
