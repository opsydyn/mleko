import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {createCarbonClock} from '../src/carbon-clock.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const source=read('Phrase.mleko').toString();
const engine=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const kinds=['buildup','drop','breakdown'];

// Two pulsed noise envelopes with independent seeds and pulse periods.
// Their rises are four beats apart, but their final falls are eight apart.
// Neither beat grids nor labels are passed to the scanner.
const shapes=[
  {bpm:120,buildup:16,drop:32,breakdown:48},
  {bpm:125,buildup:20,drop:36,breakdown:56}
];
function noise({bpm,buildup,drop,breakdown},deck){
  const sampleRate=48000,period=sampleRate*60/bpm;
  const pcm=new Float32Array((breakdown+12)*period);
  let seed=93103+deck,smooth=0;
  for(let i=0;i<pcm.length;i++){
    const beat=i/period,phase=(i%period)/period;
    const level=beat<buildup ? .035 :
      beat<drop ? .035*2**(3.4*(beat-buildup)/(drop-buildup)) :
      beat<breakdown ? .9 : .05;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    smooth=.93*smooth+.07*(seed/2**31-1);
    pcm[i]=level*(.24+Math.exp(-phase*7))*smooth;
  }
  return {sampleRate,numberOfChannels:1,length:pcm.length,getChannelData:()=>pcm};
}

test('Detected sections drive both Carbon clocks from unlabelled pulsed noise',async t=>{
  const scans=await Promise.all(shapes.map((shape,i)=>engine.scanDeck(i,noise(shape,i))));
  const reverse=carbonSyntax(source).setMaster('dusk','dawn');
  for(const text of [source,reverse]){
    const plan=engine.compile(text);
    assert(plan.ok,plan.message);
    assert.deepEqual(plan.phrase.cues,[]);
    const tracks=scans.map((scan,i)=>{
      const grid=scan.gridFor(plan.decks[i],plan);
      assert(grid.reliable && !grid.pinned);
      assert.deepEqual(grid.markers.map(m=>m.kind),kinds);
      for(const m of grid.markers){
        assert(!m.manual && m.confidence>=plan.phrase.confidence);
        // A gradual rise has a windowed onset. Steps have distinct edges.
        const tolerance=m.kind==='buildup'?2:0;
        assert(Math.abs(m.beat-shapes[i][m.kind])<=tolerance);
      }
      return {grid,time:0,speed:1,playing:true,loop:false,duration:scan.duration};
    });
    const lead=plan.master,follow=1-lead;
    const clock=createCarbonClock(engine.carbon,plan,tracks);
    let row=clock.next(),worstPhase=0,matched=0;
    const applied=[];
    const {pairs,edits,rejected}=row.phrase.route;
    assert.equal(rejected,0);
    assert.deepEqual(pairs.map(p=>p.kind),kinds);
    assert(edits.length>=2);
    for(const p of pairs){
      const expected=shapes[follow][p.kind]-shapes[lead][p.kind];
      assert.equal(p.follower-p.leader,expected);
    }

    // Check actual source positions on each side of each cut and when
    // each section first reaches the mix and image control lanes.
    for(let frame=0;frame<4000 && matched<pairs.length;frame++,row=clock.next()){
      assert.equal(row.reason,'locked');
      const signals=scans.map((s,i)=>s.signals(tracks[i].grid,
        i?row.timeB:row.timeA,true,i?row.rateB:row.rateA));
      const m=signals[lead],f=signals[follow];
      const delta=f.beat-m.beat;
      worstPhase=Math.max(worstPhase,Math.abs(delta-Math.round(delta)));
      assert(Math.abs(m.bpm-f.bpm)<1e-7);
      if(row.phrase.cut){
        applied.push(row.phrase.cut);
        assert(Math.abs(delta-row.phrase.cut.shift)<1e-7);
      }
      const pair=pairs[matched];
      if(m.beat<pair.leader)continue;
      assert.equal(m.section,pair.kind);
      assert.equal(f.section,pair.kind);
      assert(Math.abs((m.beat-pair.leader)-(f.beat-pair.follower))<1e-7);
      matched++;
    }
    assert.equal(matched,3);
    assert.deepEqual(applied,edits);
    assert(worstPhase<1e-7);
    t.diagnostic((lead?'B':'A')+' leads · '+pairs.map(p=>p.kind+' '+p.leader+'→'+p.follower).join(', ')+
      ' · edits '+applied.map(e=>e.by).join(', ')+' · max planned phase error '+worstPhase.toExponential(2)+' beats');
  }
});

