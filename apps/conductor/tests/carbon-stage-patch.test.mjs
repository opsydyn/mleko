import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEngine } from '../src/engine.mjs';
import { carbonSyntax } from '../src/carbon-editor.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const score=read('Stage.mleko').toString();
const {carbon}=await makeEngine(read('dist/mleko.wasm'),{events:[],kicks:[]});
const live=carbon.compile(score);
assert.ok(live.ok,live.message);
function checked(text){
  const draft=carbon.check(text);
  assert.ok(draft.ok,draft.message);
  const syntax=carbonSyntax(text);
  assert.equal(syntax.parts.map(t=>t.text).join(''),text);
  assert.deepEqual(syntax.projections.map(p=>({
    target:p.target,by:p.by.text+'.'+p.signal.text,depth:Number(p.depth.text)
  })).sort((a,b)=>a.target.localeCompare(b.target)),
  [...draft.projections??[]].sort((a,b)=>a.target.localeCompare(b.target)));
  assert.equal(carbon.current,live);
  return syntax;
}

test('A visual cable can be added and removed on a legacy score without rewriting CRLFs or comments',()=>{
  const legacy=read('Carbon.mleko').toString().replaceAll('\n','\r\n');
  const syntax=checked(legacy);
  const added=syntax.setProjection('ring.scatter',{by:'gesture.cue'});
  assert.match(added,/\r\n    project\(ring\.scatter, by: gesture\.cue, depth: 0\.8\)\r\n/);
  assert.equal(checked(added).setProjection('ring.scatter',null),legacy);
  assert.equal(syntax.setProjection('ring.scatter',null),legacy);
});

test('Repatching edits only the source tokens, including a source interrupted by a comment',()=>{
  const input=score.replace('"Stage"','"🎛 project(silk.fold, by: key.change)"')
    .replaceAll('dawn','project')
    .replace('by: project.bass, depth: 0.92','by: project. # project(ring.twist)\n      bass, depth: 0.92');
  const first=checked(input);
  assert.equal(first.routes.length,4);
  assert.equal(first.projections.length,live.projections.length);
  const next=first.setProjection('silk.fold',{by:'key.tension'});
  assert.equal(next,input.replace('by: project. #','by: key. #').replace('bass, depth: 0.92','tension, depth: 0.92'));
  const changed=checked(next).setProjection('silk.fold',{depth:0});
  assert.equal(changed,next.replace('depth: 0.92','depth: 0'));
  const removed=checked(changed).setProjection('silk.fold',null);
  assert.ok(removed.includes('# project(ring.twist)'));
  assert.equal(checked(removed).projections.length,first.projections.length-1);
});

test('Reversed patch order, repeated sources and edited deck names preserve the addressed target',()=>{
  const plain=read('Carbon.mleko').toString().replaceAll('dawn','key').replaceAll('dusk','mix');
  let text=plain;
  for(const target of [...carbon.projectionTargets].reverse())
    text=carbonSyntax(text).setProjection(target,{by:'mix.drums',depth:0.375});
  const patched=checked(text).setProjection('ring.ripple',{by:'key.hit',depth:1});
  assert.equal(patched,text.replace('ring.ripple, by: mix.drums, depth: 0.375','ring.ripple, by: key.hit, depth: 1'));
  assert.equal(checked(patched).projections.length,11);
  for(const target of carbon.projectionTargets)
    text=carbonSyntax(text).setProjection(target,null);
  assert.equal(text,plain);
});
