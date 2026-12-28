import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {makeEngine} from '../src/engine.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const score=read('Counterpoint.mleko').toString();
const check=text=>{
  const draft=carbon.check(text);
  assert(draft.ok,draft.message);
  return draft;
};

test('Scene edits keep declaration order even after swapping the clock and renaming both decks',()=>{
  const custom=score.replace('"Counterpoint"','"🪩 scene(5beat) # counterpoint()"')
    .replaceAll('dawn','scene').replaceAll('dusk','counterpoint')
    .replace('drums: both','drums: # a decoy scene(0beat, drums: rest)\n      both')
    .replaceAll('\n','\r\n');
  const original=carbonSyntax(custom).setMaster('counterpoint','scene');
  const plan=check(original);
  assert.equal(plan.master,1);
  const s=carbonSyntax(original);
  assert.equal(s.parts.map(p=>p.text).join(''),original);
  assert.equal(s.scenes.length,4);
  assert.deepEqual(s.routes.map(r=>r.kind),['duck','duck','echo','echo']);
  assert.equal(s.parts.find(p=>p.start===s.scenes[1].start).kind,'command');
  assert.equal(s.parts.find(p=>p.start===s.counterpoint.start).kind,'command');
  assert.equal(s.scenes[1].harmony.kind,'value');
  const changed=s.setScene(1,{drums:0,bass:2});
  assert.equal(changed,original.replace('      both, bass: counterpoint','      scene, bass: both'));
  assert.deepEqual(check(changed).counterpoint.scenes[1],{beat:4,fade:1,sources:[0,0,2,3]});
  for(const role of s.roles)for(let i=0;i<4;i++){
    const before=plan.counterpoint.scenes[2];
    const after=check(s.setScene(2,{[role]:i}));
    const sources=[...before.sources];
    sources[s.roles.indexOf(role)]=i;
    assert.deepEqual(after.counterpoint.scenes[2],{...before,sources});
    for(const k of ['decks','harmony','stems','routes','reactions','keys'])
      assert.deepEqual(after[k],plan[k]);
  }
  assert.equal(s.setScene(2,{vocals:4}),original);
  assert.equal(s.setScene(12,{drums:2}),original);
});

test('Scene insertion preserves comments, indentation and CRLF. The cycle boundary and first beat stay protected',()=>{
  const src=score.replace('harmony: dusk)','harmony: dusk) # keep this note').replaceAll('\n','\r\n');
  const s=carbonSyntax(src);
  assert.equal(s.removeScene(0),src);
  const next=s.insertScene(0);
  assert(next.includes('# keep this note\r\n    scene(2beat,'));
  assert.deepEqual(check(next).counterpoint.scenes[1],{beat:2,fade:.5,sources:[0,1,0,1]});
  assert.equal(carbonSyntax(next).removeScene(1),src);
  const commented=next.replace('scene(2beat,','scene(2beat, # note inside\r\n      ');
  const removed=carbonSyntax(commented).removeScene(1);
  assert(removed.includes('# note inside'));
  assert.deepEqual(check(removed).counterpoint,check(src).counterpoint);
  const retimed=carbonSyntax(s.insertScene(3)).setScene(4,{beat:14.75,fade:1.25});
  assert.deepEqual(check(retimed).counterpoint.scenes[4],{beat:14.75,fade:1.25,sources:[3,1,0,2]});
  assert.equal(carbonSyntax(retimed).insertScene(4),retimed);
  const late=s.setScene(1,{fade:3.5});
  const split=check(carbonSyntax(late).insertScene(1));
  assert.deepEqual(split.counterpoint.scenes[2],{beat:7.5,fade:.5,sources:[0,2,1,3]});
  const tiny=carbonSyntax(s.setScene(0,{fade:1e-8})).setScene(1,{beat:2e-8});
  const tinySplit=carbonSyntax(tiny).insertScene(0);
  assert(tinySplit.includes('scene(0.00000001beat, fade: 0.00000001beat'));
  assert.equal(check(tinySplit).counterpoint.scenes[1].beat,1e-8);
  assert.equal(carbonSyntax(tinySplit).insertScene(0),tinySplit);
  let all=src;
  for(let pass=0;pass<2;pass++)
    for(let i=check(all).counterpoint.scenes.length-1;i>=0;i--)
      all=carbonSyntax(all).insertScene(i);
  assert.equal(check(all).counterpoint.scenes.length,16);
  assert.equal(carbonSyntax(all).insertScene(0),all);
});

test('Counterpoint and Handoff switch atomically. Bypass retains the entire scene arrangement',()=>{
  const bypass=carbonSyntax(score).setCounterpoint(false);
  assert.equal(bypass,score.replace('counterpoint(enabled: true)','counterpoint(enabled: false)'));
  assert.equal(carbonSyntax(bypass).setCounterpoint(true),score);
  const added=check(carbonSyntax(score).setTransition(true));
  assert(added.transition.enabled);
  assert.deepEqual(added.counterpoint,check(bypass).counterpoint);
  const stems=read('Stems.mleko').toString();
  const arranged=carbonSyntax(stems).setCounterpoint(true);
  const cp=check(arranged);
  assert(!cp.transition.enabled);
  assert.deepEqual(cp.counterpoint,{enabled:true,scenes:[{beat:0,fade:.5,sources:[0,1,0,1]}]});
  const handoff=check(carbonSyntax(arranged).setTransition(true));
  assert(!handoff.counterpoint.enabled);
  assert.deepEqual(handoff.transition,check(stems).transition);
  assert.deepEqual(handoff.counterpoint.scenes,cp.counterpoint.scenes);
  for(const name of ['Carbon','Handoff','Timbre']){
    const legacy=read(name+'.mleko').toString();
    assert.equal(carbonSyntax(legacy).setCounterpoint(true),legacy);
  }
});

test('Invalid scene drafts and unfinished source leave the live arrangement unchanged',()=>{
  const live=carbon.compile(score);
  assert(live.ok);
  const s=carbonSyntax(score);
  for(const bad of [s.setScene(0,{beat:1}),s.setScene(2,{beat:4}),s.setScene(3,{beat:16}),
    s.setScene(3,{fade:4.1}),score.slice(0,s.scenes[1].fade.end),score+'\nscene(']){
    assert(!carbon.check(bad).ok);
    assert.equal(carbonSyntax(bad).parts.map(t=>t.text).join(''),bad);
    assert.equal(carbon.current,live);
  }
});

test('A prepared Handoff can be edited without touching the playing scenes or changing lead',()=>{
  const base=read('Conductor.mleko').toString().replaceAll('\n','\r\n');
  const swapped=carbonSyntax(base).setMaster('dusk','dawn');
  const live=carbon.compile(swapped);
  assert(live.ok);
  const prepared=carbonSyntax(swapped).setTransition(false,true);
  assert.match(prepared,/transition\(dusk, to: dawn\) \{\r\n/);
  const s=carbonSyntax(prepared);
  const changed=s.replace([[s.transition.duration,8]]);
  const draft=check(changed);
  assert.equal(draft.transition.enabled,false);
  assert.equal(draft.transition.duration,8);
  assert.deepEqual(draft.counterpoint,live.counterpoint);
  assert.deepEqual(draft.conduct,live.conduct);
  assert.equal(carbon.current,live);
  const ready=check(carbonSyntax(changed).setTransition(true));
  assert.equal(ready.counterpoint.enabled,false);
  assert.deepEqual(ready.transition,{...draft.transition,enabled:true});
});
