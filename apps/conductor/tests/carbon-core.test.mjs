import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';

const read = name => readFileSync(new URL('../'+name,import.meta.url));
const demo=read('Carbon.mleko').toString();
const blank=`score "Pair" {
  source left : Deck = local(ink: ice, trim: 1)
  source right : Deck = local(ink: peach, trim: 1)
  carbon(master: right, cycle: 8beat) {
    at(0beat, mix: 0, pull: 0.25, scatter: 0.75)
    at(4beat, mix: 1, pull: 0.75, scatter: 0.25)
  }
}`;
const engine=()=>makeEngine(read('dist/mleko.wasm'),JSON.parse(read('assets/track.json')));
const near=(x,y,tolerance=1e-11)=>assert(Math.abs(x-y)<tolerance,x+' != '+y);

test('Carbon is compiled by the shared engine, maintains separate typed decks and reverts after checking drafts',async()=>{
  const e=await engine();
  const original=e.compile(demo);
  assert(original.ok,original.message);
  assert.equal(original.kind,'carbon');
  assert.equal(original.title,'Carbon');
  assert.equal(original.decks.length,2);
  assert.notEqual(original.decks[0].name,original.decks[1].name);
  assert(original.keys.length>1 && original.routes.length>1 && original.reactions.length>0);
  const snapshot=e.carbon.frame();
  const draft=e.check('\ufeff# 🎶\n'+blank.replace('trim: 1)','trim: 0.6, tempo: 95.5bpm, origin: 43ms)'));
  assert(draft.ok,draft.message);
  assert.deepEqual(draft.decks[0],{name:'left',ink:'#7adffc',trim:0.6,tempo:95.5,origin:0.043});
  assert.deepEqual(draft.decks[1],{name:'right',ink:'#ff976f',trim:1,tempo:'auto',origin:'auto'});
  assert.equal(draft.master,1);
  assert.equal(e.carbon.frame({},draft).gainA,0.6);
  assert.throws(()=>{draft.keys[0].beat=1;},TypeError);
  assert.equal(e.current,original);
  assert.equal(e.carbon.current,original);
  assert.deepEqual(e.carbon.frame(),snapshot);
  e.wasm.memory.grow(1);
  assert.deepEqual(e.carbon.frame(),snapshot);
  assert(e.compile(read('Rest.mleko').toString()).ok);
  assert.equal(e.current.title,'Rest');
  assert.equal(e.compile(demo).kind,'carbon');
  assert.deepEqual(e.carbon.frame(),snapshot);
});

test('Carbon rejects aliases, units, thresholds, cycles and duplicated routes without changing the live output',async()=>{
  const e=await engine(), active=e.compile(blank);
  const first=e.carbon.frame();
  const inserted = body => blank.replace('  }\n}',body+'\n  }\n}');
  for(const [from,to] of [
    ['source right','source left'],['Deck','Track'],['right, cycle','q, cycle'],
    ['trim: 1','trim: 1.1'],['8beat','8bar'],['8beat','0beat'],['8beat','8.5beat'],
    ['8beat','257beat'],['0beat','0.5beat'],['4beat','0beat'],['4beat','8beat'],
    ['mix: 0','mix: 1beat'],['pull: 0.25','pull: -0.5'],['scatter: 0.75','scatter: 2'],
    ['trim: 1','trim: 1, tempo: 130s, origin: auto'],
    ['trim: 1','trim: 1, tempo: 20bpm, origin: auto'],
    ['trim: 1','trim: 1, tempo: 100bpm, origin: 2beat']
  ]) {
    const bad=e.carbon.compile(blank.replace(from,to));
    assert.equal(bad.ok,false,from+' -> '+to);
    assert(bad.message && bad.line>0 && bad.column>0);
    assert.equal(e.carbon.current,active);
    assert.deepEqual(e.carbon.frame(),first);
  }
  for (const body of [
    'duck(right, by: right.bass, depth: 0.5)',
    'duck(right, by: left.pitch, depth: 0.5)',
    'duck(right, by: left.hit, depth: 0.5) duck(right, by: left.bass, depth: 0.5)',
    'echo(left, by: right.hit, delay: 100ms, send: 1)',
    'echo(left, by: right.hit, delay: 3beat, send: 1)',
    'echo(left, by: right.hit, delay: 1beat, send: 2)',
    'on left.beat { pull: 1, scatter: 0, flash: 0 }',
    'on right.flow { pull: 0, scatter: 1, flash: 0 } '.repeat(2)
  ]) assert(!e.carbon.check(inserted(body)).ok,body);
  const bad=blank.replace('Pair','Päír').replace('mix: 0','mix: 9');
  const diagnostic=e.compile(bad);
  assert.equal(diagnostic.offset,bad.indexOf('9'));
  assert.equal(diagnostic.line,5);
  assert.equal(e.carbon.check('#'+'é'.repeat(8192)).ok,false);
  assert.deepEqual(e.carbon.frame(),first);
});

test('Carbon interpolates and wraps exactly on the chosen master, preserving equal power across manual sweeps',async()=>{
  const e=await engine();
  assert(e.compile(blank).ok);
  const frame=e.carbon.frame;
  const measure=beat=>frame({a:{beat:127.125,bpm:240},b:{beat,bpm:77}});
  near(measure(-2).mix,0.5);
  near(measure(8000004).mix,1);
  near(measure(1).mix,0.15625);
  near(measure(1).pull,0.328125);
  near(measure(7).scatter,0.671875);
  for(let i=0;i<=1000;i++) {
    const x=i/1000, pos=frame({mix:x,b:{beat:2.5}});
    near(pos.gainA*pos.gainA+pos.gainB*pos.gainB,1);
    near(pos.gainA,Math.cos(x*Math.PI/2));
    near(pos.autoMix,measure(2.5).mix);
    near(pos.phase,2.5/8);
    near(pos.cycleBeat,2.5);
  }
  for (const beat of [0,4,8]) {
    const f=measure(beat);
    near(f.mix,measure(beat-1e-6).mix);
    near(f.mix,measure(beat+1e-6).mix);
    near(f.pull,measure(beat+8).pull);
  }
  // Every segment, including the return to key zero, crosses the same
  // independent cubic reference on this deliberately dense automation lane.
  const packed=n=>blank.replace('8beat','16beat').replace(/^    at.+$/gm,'').replace('  }\n}',
    Array.from({length:n},(_,i)=>'    at('+i/4+'beat, mix: '+i%2+', pull: 1, scatter: 0)').join('\n')+'\n  }\n}');
  const full=e.check(packed(64));
  assert(full.ok,full.message);
  assert.equal(full.keys.length,64);
  assert.match(e.check(packed(65)).message,/64 keys/);
  for(let i=0;i<65536;i++){
    const segment=i/1024,u=segment%1,w=u*u*(3-2*u);
    near(frame({b:{beat:i/4096}},full).autoMix,Math.floor(segment)%2 ? 1-w : w);
  }
  assert.throws(()=>frame({mix:NaN}),RangeError);
  assert.throws(()=>frame({a:{bass:Infinity}}),RangeError);
  assert.throws(()=>frame({a:{beat:NaN}}),RangeError);
  assert.throws(()=>frame({b:{sectionAmount:-1}}),RangeError);
});

test('Reciprocal Carbon routes are pre-effect and gate independently on silence, pause and crossfade endpoints',async()=>{
  const e=await engine();
  const input=blank.replace('  }\n}',`
    duck(left, by: right.bass, depth: 0.5)
    echo(right, by: left.hit, delay: 0.75beat, send: 0.6)
    on left.drop { pull: 1, scatter: 1, flash: 1 }
    on right.buildup { pull: 0, scatter: 0, flash: 0 }
  }
}`);
  const p=e.compile(input);
  assert(p.ok,p.message);
  const a={playing:true,bass:0,hit:1,energy:0.8,section:'drop'};
  const b={playing:true,bass:0.8,hit:0,energy:0.4,section:'buildup'};
  const frame=e.carbon.frame;
  const mixed=frame({a,b,mix:0.5});
  near(mixed.gainA,0.6*Math.SQRT1_2);
  near(mixed.wetB,0.6*Math.SQRT1_2);
  near(mixed.delayB,0.75);
  near(mixed.duckA,0.4);
  near(mixed.duckB,0);
  near(mixed.pull,0.5);
  near(mixed.scatter,0.5);
  near(mixed.flash,0.5);
  near(frame({a,b:{...b,playing:false},mix:0.5}).duckA,0);
  near(frame({a,b:{...b,playing:false},mix:0.5}).wetB,0);
  near(frame({a,b:{...b,energy:0},mix:0.5}).wetB,0);
  near(frame({a,b,mix:1}).wetB,0);
  near(frame({a,b,mix:0}).gainA,1);
  near(frame({a,b,mix:0}).gainB,0);
  near(frame({a,b,mix:0}).flash,1);
  near(frame({a:{...a,sectionAmount:0},b,mix:0}).flash,0);
  near(frame({a:{...a,playing:false},b,mix:0.5}).wetB,0);
  near(frame({a,b:{...b,bass:0},mix:0.5}).wetB,mixed.wetB);
});

test('Section handoffs respect transport state, overlap, fade, manual override and hot edits',async()=>{
  const e=await engine();
  const score=blank.replace('  }\n}',`
    on left.drop { pull: 1, scatter: 0.1, flash: 0, mix: 0.8 }
    on right.breakdown { pull: 0, scatter: 0.4, flash: 0, mix: 0.2 }
  }
}`);
  const plan=e.compile(score);
  assert(plan.ok,plan.message);
  assert.equal(plan.reactions[1].mix,.2);
  const a={playing:true,section:'drop'};
  const b={playing:true,section:'flow',beat:0};
  const frame=e.carbon.frame;
  near(frame({a,b}).mix,.8);
  near(frame({a,b:{...b,playing:false}}).mix,0);
  near(frame({a:{...a,sectionAmount:.5},b}).mix,.4);
  near(frame({a,b:{...b,section:'breakdown'}}).mix,.5);
  near(frame({a,b,mix:.17}).mix,.17);
  near(frame({a,b,mix:.17}).autoMix,.8);
  assert(!e.check(score.replace('mix: 0.8','mix: 1.1')).ok);
  near(frame({a,b}).mix,.8);
});
