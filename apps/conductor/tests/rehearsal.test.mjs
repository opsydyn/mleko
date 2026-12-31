import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeEngine} from '../src/engine.mjs';
import {carbonSyntax} from '../src/carbon-editor.mjs';
import {recordCarbonLane,monitorScore} from '../src/carbon-rehearsal.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const score=String(read('Conductor.mleko'));
const active=carbon.compile(score);
function checked(text){
  const draft=carbon.check(text);
  assert.ok(draft.ok,draft.message);
  return {draft,syntax:carbonSyntax(text),text};
}
const pin=(file,index,holds=[-1,-1,-1,-1])=>monitorScore(checked(file),index,holds,carbon,carbonSyntax);
const record=(file,points,lane='pull')=>recordCarbonLane(file,checked(file).draft,lane,points,carbonSyntax);

test('audition holds a scene over every clock phase, even with a transition in the written score',()=>{
  for(const file of [score,String(read('Console.mleko'))]){
    const {draft}=checked(file);
    for(const [i,scene] of draft.counterpoint.scenes.entries()){
      const solo=pin(file,i);
      assert.equal(solo.conduct.enabled,false);
      assert.equal(solo.counterpoint.enabled,true);
      assert.ok(!solo.transition?.enabled);
      assert.ok(solo.counterpoint.scenes.every(s=>s.fade===0&&String(s.sources)===String(scene.sources)));
      assert.equal(carbon.current,active);
    }
    assert.throws(()=>pin(file,99),/scene/);
  }
});

test('listening overrides keep the author’s program isolated and preserve unpinned sources',()=>{
  const file=score.replaceAll('dawn','halo').replaceAll('dusk','ember');
  const pinned=pin(file,null,[1,-1,0,3]);
  for(const [n,r] of pinned.conduct.rules.entries()){
    assert.deepEqual(r.sources,[1,active.conduct.rules[n].sources[1],0,3]);
  }
  assert.equal(carbon.current,active);
  assert.deepEqual(pin(file,null).conduct,active.conduct);
});

test('a take merges repeated points, interpolates untouched fields and preserves inline comments and CRLF',()=>{
  const file=score.replace('scatter: 0.12)','scatter: 0.12) # at(0beat) ☾').replaceAll('\n','\r\n');
  const edited=record(file,[[2,.3],[2,.8],[4,.65],[1,.9],[14,.14]]);
  assert.ok(edited.includes('# at(0beat) ☾\r\n    at(1beat,'));
  assert.equal(edited.replaceAll('\r\n','').includes('\n'),false);
  const {draft}=checked(edited);
  assert.deepEqual(draft.keys.map(k=>k.beat),[0,1,2,4,8,12,14]);
  assert.deepEqual(draft.keys[2],{beat:2,mix:.35,pull:.8,scatter:.23});
  assert.deepEqual(draft.keys.at(-1),{beat:14,mix:.65,pull:.14,scatter:.345});
  assert.deepEqual(draft.keys[3],{...active.keys[1],pull:.65});
  assert.equal(carbon.current,active);
});

test('a full bank accepts replacement and refuses overflow atomically',()=>{
  const samples=Array.from({length:64},(_,i)=>[i*.25,i/64]);
  const full=record(score,samples,'mix');
  const next=checked(record(full,[[0,1]],'scatter'));
  assert.equal(next.draft.keys.length,64);
  assert.equal(next.draft.keys[0].scatter,1);
  assert.throws(()=>record(full,[[.125,.5]]),/64 points/);
  assert.throws(()=>record(score,[[16,1]]),/sample/);
  assert.throws(()=>record(score,[[2,Infinity]]),/sample/);
  assert.equal(carbon.current,active);
});
