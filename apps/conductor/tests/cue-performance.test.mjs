import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';

const file=path=>readFileSync(new URL('../'+path,import.meta.url));
const engine=await makeEngine(file('dist/mleko.wasm'),{events:[],kicks:[]});
const core=engine.carbon;
const cue=file('Cue.mleko').toString(),old=file('Conductor.mleko').toString();
function parse(score){
  const plan=core.check(score);
  assert.ok(plan.ok,plan.message);
  return plan;
}
const near=(x,y,e=1e-7)=>assert.ok(Math.abs(x-y)<e,x+' expected '+y);

test('Blood separates the two pad banks, checks each typed field and clears legacy previews',()=>{
  const live=core.compile(cue);
  assert.ok(live.ok);
  assert.deepEqual(live.performance[0],{pads:[0,8,16,null],loop:{at:0,length:4,enabled:false}});
  assert.ok(Object.isFrozen(live.performance[1].pads));
  for(const change of ['pad: 0','pad: 5','pad: 1.5','pad: 2','pad: true','pad: 4beat']){
    const error=core.check(cue.replace('pad: 1',change));
    assert.equal(error.ok,false,change);assert.ok(error.line>0);
  }
  for(const [from,to] of [['at: 8beat','at: 8ms'],['at: 8beat','at: 65537beat'],['hotcue(dawn','hotcue(unknown'],
      ['length: 4beat','length: 3beat'],['length: 4beat','length: 0.25beat'],['length: 4beat','length: 32beat'],
      ['beatloop(dawn','beatloop(dusk'],['enabled: false','enabled: 1']]){
    assert.equal(core.check(cue.replace(from,to)).ok,false,to);
  }
  assert.equal(parse(file('StemRelay.mleko').toString()).performance,undefined);
  assert.equal(parse(old).performance,undefined);
  assert.equal(core.current,live);
  assert.equal(live.performance[1].pads[2],16);
});

test('Token edits preserve deck names, comments, fractional beats and CRLF on insertion and removal',()=>{
  const original=old.replaceAll('dawn','sun').replaceAll('dusk','moon').replace('    # Follow','    # hotcue(sun, pad: 1, at: 6beat)\n    # Follow').replaceAll('\n','\r\n');
  const a=carbonSyntax(original).setPad(1,3,32.625);
  const b=carbonSyntax(a).setBeatLoop(1,{at:16.5,length:.5,enabled:true});
  const c=carbonSyntax(b).setPad(0,2,5);
  assert.equal(parse(c).performance[0].pads[2],5);
  assert.deepEqual(parse(c).performance[1],{pads:[null,null,null,32.625],loop:{at:16.5,length:.5,enabled:true}});
  assert.equal(carbonSyntax(c).setBeatLoop(1,{length:1,enabled:false}),c.replace('length: 0.5beat, enabled: true','length: 1beat, enabled: false'));
  assert.equal(carbonSyntax(c).setPad(1,3,6),c.replace('32.625beat','6beat'));
  assert.equal(carbonSyntax(c).setPad(0,2,null),b);
  assert.equal(carbonSyntax(b).setBeatLoop(1,null),a);
  assert.equal(carbonSyntax(a).setPad(1,3,null),original);
  assert.equal(carbonSyntax(c).parts.find(t=>t.text==='hotcue').kind,'command');
});

test('Native wrapping retains pre-roll and overshoot and only captures within valid bounds',()=>{
  for(const length of [.5,1,2,4,8,16]){
    near(core.captureBeat(5.98,length),length===.5?5.5:5);
    near(core.loopBeat(2.4,2.5,length),2.4);
    near(core.loopBeat(2.5+length-1e-12,2.5,length),2.5);
    near(core.loopBeat(2.5+length*430+.213,2.5,length),2.713);
  }
  assert.equal(core.captureBeat(NaN,1),-1);
  assert.equal(core.captureBeat(-.1,1),-1);
  assert.equal(core.captureBeat(65537,1),-1);
});

function tracks(){
  return [120,127].map((bpm,i)=>{
    const r=bpm/60,s=r+(i===0?.12:-.08);
    const grid={reliable:true,beatAt:t=>t<2?t*r:2*r+(t-2)*s,secondsAt:b=>b<2*r?b/r:2+(b-2*r)/s,
      tempoAt:t=>60*(t<2?r:s),markers:[],sections:[],keys:[]};
    return {grid,duration:1000,speed:1,playing:true,time:grid.secondsAt(3),loop:false};
  });
}
const score=(master,a,b)=>{
  let source=cue.replace(/    (?:timbre|harmony|pace|phrase|pair)\(.*\n/g,'');
  if(master)source=source.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk');
  for(const [i,length] of [a,b].entries())if(length)
    source=carbonSyntax(source).setBeatLoop(i,{enabled:true,at:3,length});
  return parse(source);
};

for(const master of [0,1])test('Both deck loops retain independent musical phase through tempo changes with lead '+'AB'[master],()=>{
  for(const [a,b] of [[.5,0],[0,1],[2,4],[8,.5],[16,8]]){
    const p=score(master,a,b),d=tracks(),clock=createCarbonClock(core,p,d);
    let beats=3;
    for(let j=0;j<3200;j++){
      const row=clock.next(.013);
      assert.equal(row.reason,'locked');
      for(const [k,t] of [row.timeA,row.timeB].entries()){
        const len=k?b:a;
        near(d[k].grid.beatAt(t),len?3+(beats-3+1e-9)%len:beats,1e-6);
      }
      const g=d[master].grid,x=master?row.timeB:row.timeA;
      beats+=g.beatAt(x+.013)-g.beatAt(x);
    }
  }
});

test('Free-running loop ends, weak grids, an invalidated recording and exact strikes',()=>{
  const d=tracks(),p=score(0,1,0),g=d[0].grid;
  const playing=createCarbonClock(core,p,d,{strike:true});
  playing.next(.49);
  const r=playing.next(.03),s=playing.next();
  assert.equal(playing.interpolate(r,s,.9),r);
  const free={...p,lock:{...p.lock,enabled:false}};
  d[1].playing=false;
  const clock=createCarbonClock(core,free,d);
  for(let j=0;j<200;j++){
    const row=clock.next(.017);
    assert.ok(g.beatAt(row.timeA)<4);
    assert.equal(row.playB,false);
  }
  d[0].duration=g.secondsAt(3.75);
  assert.equal(core.loopFor(p.performance[0].loop,d[0]),null);
  const short=createCarbonClock(core,free,d);
  short.next(.6);assert.equal(short.next().playA,false);
  d[0].duration=10;g.reliable=false;
  assert.equal(core.loopFor(p.performance[0].loop,d[0]),null);
  const weak=createCarbonClock(core,free,d);
  weak.next(.6);assert.ok(g.beatAt(weak.next().timeA)>4);
  const pair=tracks();pair[1].time=pair[1].grid.secondsAt(6.8);
  const hit=createCarbonClock(core,score(0,0,0),pair,{strike:true}).next();
  near(hit.timeA,pair[0].time);near(hit.timeB,pair[1].time);
});

test('Looping holds handoff, deactivation restores the same relay score',()=>{
  const original=file('StemRelay.mleko').toString();
  const loop=carbonSyntax(original).setBeatLoop(0,{at:3,length:1,enabled:true});
  const p=parse(loop),d=tracks();
  d.forEach((t,i)=>{t.grid.keys=core.harmonic.bind(t.grid,t.duration,[],p,i);});
  assert.ok(p.relay);
  d[0].time=d[0].grid.secondsAt(3.3);
  d[1].time=d[1].grid.secondsAt(8);
  const hit=createCarbonClock(core,parse(original),d,{strike:true}).next();
  near(hit.timeB,d[1].time);
  assert.equal(hit.handoff,undefined);
  d[1].time=d[1].grid.secondsAt(3.01);
  d[0].time=d[0].grid.secondsAt(4.8);
  const follower=parse(carbonSyntax(original).setBeatLoop(1,{at:3,length:1,enabled:true}));
  near(createCarbonClock(core,follower,d).next().timeB,d[1].time);
  assert.equal(createCarbonClock(core,p,d).next().handoff,undefined);
  assert.ok(createCarbonClock(core,parse(original),d).next().handoff);
});
