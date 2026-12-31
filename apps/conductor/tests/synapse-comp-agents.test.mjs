import test from 'node:test';
import assert from 'node:assert/strict';
import {suggest} from '../synapse/comp/agents.mjs';

const rate=48000;
const policy={automation:{drop:100,breakdown:100,cue:100,intro:0}};
const base={hz:1000,gain:0,threshold:-18,ratio:1,spread:100};
const move=(frame,value,key='gain')=>({frame,value,key});
const source=(id,events=[],settings={})=>({id,end:3*rate,take:{rate,frames:3*rate,base:{...base,...settings},events}});
const passage=(i,role='drop')=>({start:i*rate,end:(i+1)*rate,role,
  mix:{at:i,level:-15,side:20,crest:14,bands:[20,50,30],ticks:[0,.38,1]}});
const all=[passage(0),passage(1),passage(2)];

test('Comp selects distinct takes at drifted beat positions and preserves every original',()=>{
  const sources=[
    source('A',[move(0,2),move(2*rate,-2)]),
    source('B',[move(rate,120,'spread')])
  ];
  const initial=structuredClone(sources);
  const plan=suggest(sources,all,policy);
  assert.deepEqual(plan.map(p=>p.source),['A','B','A']);
  assert.equal(plan[0].fade,0);
  for(const {fade} of plan.slice(1)){
    assert.ok(Number.isInteger(fade)&&fade>0&&fade<=125);
  }
  for(const {reason,scores} of plan){
    assert.match(reason,/Beat-aligned/);
    assert.equal(scores.length,2);
    assert.ok(scores.every(s=>s.score>=0&&s.score<=100));
  }
  assert.deepEqual(suggest(sources,all,policy),plan);
  assert.deepEqual(sources,initial);
});

test('Comp rewards gesture timing against mix ticks and ignores density and bypassed controls',()=>{
  const onBeat=move(rate*1.38,3);
  onBeat.frame=Math.round(onBeat.frame);
  const sources=[
    source('late',[move(rate*1.5,3)]),
    source('on',[onBeat]),
    source('repeated',[onBeat,...Array.from({length:9999},(_,i)=>move(onBeat.frame+i+1,3))]),
    source('inactive',[move(rate,6500,'hz'),move(rate+50,-25,'threshold')]),
    source('same-frame',[move(rate,2),move(rate,0)]),
    source('jitter',Array.from({length:1000},(_,i)=>move(rate+i,i%2?3:-3)))
  ];
  const [winner]=suggest(sources,[all[1]],policy);
  assert.equal(winner.source,'on');
  const [late,on,repeated,inactive,same,jitter]=winner.scores;
  assert.ok(on.score>late.score);
  assert.equal(on.score,repeated.score);
  assert.equal(inactive.score,same.score);
  assert.ok(jitter.score<inactive.score);
  const [fallback]=suggest(sources.slice(0,2),[{...all[1],mix:null}],policy);
  assert.doesNotMatch(fallback.reason,/Beat-aligned/);
});

test('Comp evaluates starting values and carried settings against the matched reference',()=>{
  const p={...all[0],ref:{level:-14,side:36}};
  const [result]=suggest([source('narrow',[],{spread:80}),source('wide',[],{spread:120})],[p],policy);
  assert.equal(result.source,'wide');
  assert.match(result.reason,/reference width/);
  const [carried]=suggest([source('flat'),source('cut',[move(20,-3)])],
    [{...all[1],ref:{level:-12,bands:[26,41,33]}}],policy);
  assert.equal(carried.source,'cut');
  assert.match(carried.reason,/reference midrange/);
  const [quiet]=suggest([source('flat'),source('wide',[],{spread:120})],
    [{...p,mix:{...p.mix,level:-100}}],policy);
  assert.equal(quiet.source,'flat');
  assert.match(quiet.reason,/Quiet/);
  const [bypass]=suggest([source('flat'),source('active',[move(0,3)])],[passage(0,'intro')],policy);
  assert.equal(bypass.source,'flat');
});

test('Comp prefers steady joins over marginal local wins and does not switch on ties',()=>{
  const a=source('A',[move(0,2),move(2*rate,0)]);
  const b=source('B',[move(rate,.2)]);
  const plan=suggest([a,b],all,policy);
  assert.deepEqual(plan.map(p=>p.source),['A','A','A']);
  assert.ok(plan[1].scores[0].score<plan[1].scores[1].score);
  assert.match(plan[1].reason,/Smoother join/);
  assert.ok(plan.every(p=>p.fade===0));
  assert.deepEqual(suggest([source('A'),source('B')],all,policy).map(p=>p.source),['A','A','A']);
});

test('Comp excludes uncovered passages, distinguishes optional holds and checks frame boundaries',()=>{
  const partial={...source('partial',[move(0,4)]),end:rate,recordedFrames:rate};
  assert.throws(()=>suggest([partial],all,policy),/passage 2/);
  const backed=source('full');
  const plan=suggest([partial,backed],all,policy);
  assert.equal(plan[0].source,'partial');
  assert.equal(plan[1].scores.length,1);
  const extended=suggest([{...partial,end:3*rate},backed],all,policy);
  assert.deepEqual(extended.map(p=>p.source),['partial','full','full']);
  assert.match(extended[2].scores[0].reason,/Held tail/);
  assert.equal(extended[2].fade,0);
  assert.deepEqual(suggest([],[],policy),[]);
});
